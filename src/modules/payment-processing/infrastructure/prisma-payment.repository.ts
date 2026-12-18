import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../../infrastructure/database/prisma.service";
import { ConflictError, NotFoundError, ValidationError } from "../../../shared/errors";
import { PaymentState } from "../domain";
import { PAYMENT_EVENT_TYPES } from "../../../shared/events";
import type {
  CreateBillInquiryRecord,
  CreatePaymentRecord,
  IdempotencyAcquireResult,
  LockBillInquiryDto,
  DueRetryAttemptDto,
  PaymentRecordDto,
  PaymentRepositoryPort,
} from "../application/payment.repository.port";

@Injectable()
export class PrismaPaymentRepository implements PaymentRepositoryPort {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
  ) {}

  async createBillInquiry(record: CreateBillInquiryRecord): Promise<LockBillInquiryDto> {
    const created = await this.prisma.billInquiry.create({
      data: {
        customerId: record.customerId,
        serviceId: record.serviceId,
        billReference: record.billReference,
        billAmount: record.billAmount,
        feeAmount: record.feeAmount,
        totalAmount: record.totalAmount,
        expiresAt: record.expiresAt,
      },
    });

    return {
      id: created.id,
      customerId: created.customerId,
      serviceId: created.serviceId,
      billReference: created.billReference,
      billAmount: created.billAmount.toString(),
      feeAmount: created.feeAmount.toString(),
      totalAmount: created.totalAmount.toString(),
      expiresAt: created.expiresAt,
    };
  }

  async findBillInquiry(inquiryId: string): Promise<LockBillInquiryDto | null> {
    const found = await this.prisma.billInquiry.findUnique({
      where: { id: inquiryId },
    });
    if (!found) {
      return null;
    }
    return {
      id: found.id,
      customerId: found.customerId,
      serviceId: found.serviceId,
      billReference: found.billReference,
      billAmount: found.billAmount.toString(),
      feeAmount: found.feeAmount.toString(),
      totalAmount: found.totalAmount.toString(),
      expiresAt: found.expiresAt,
    };
  }

  async acquireIdempotency(
    customerId: string,
    idempotencyKey: string,
    requestHash: string,
  ): Promise<IdempotencyAcquireResult> {
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    try {
      await this.prisma.idempotencyKey.create({
        data: {
          customerId,
          idempotencyKey,
          requestHash,
          status: "PROCESSING",
          expiresAt,
        },
      });
      return { kind: "NEW", requestHash };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const existing = await this.prisma.idempotencyKey.findUnique({
          where: {
            customerId_idempotencyKey: {
              customerId,
              idempotencyKey,
            },
          },
        });
        if (!existing) {
          throw error;
        }
        if (existing.requestHash !== requestHash) {
          return { kind: "CONFLICT", requestHash: existing.requestHash };
        }
        if (existing.expiresAt.getTime() <= Date.now()) {
          throw new ValidationError(
            "Idempotency key has expired",
            "IDEMPOTENCY_KEY_EXPIRED",
            { idempotencyKey },
          );
        }
        if (existing.status === "PROCESSING") {
          return {
            kind: "PROCESSING",
            requestHash,
            paymentId: existing.paymentId ?? undefined,
          };
        }
        return {
          kind: "REPLAY",
          requestHash,
          paymentId: existing.paymentId ?? undefined,
          responsePayload: existing.responsePayload ?? undefined,
        };
      }
      throw error;
    }
  }

  async storeIdempotencyResponse(
    customerId: string,
    idempotencyKey: string,
    paymentId: string,
    status: "PROCESSING" | "COMPLETED" | "FAILED",
    responsePayload: unknown,
  ): Promise<void> {
    await this.prisma.idempotencyKey.update({
      where: {
        customerId_idempotencyKey: {
          customerId,
          idempotencyKey,
        },
      },
      data: {
        status,
        paymentId,
        responsePayload: this.toJson(responsePayload),
      },
    });
  }

  async releaseProcessingIdempotency(
    customerId: string,
    idempotencyKey: string,
  ): Promise<void> {
    await this.prisma.idempotencyKey.deleteMany({
      where: { customerId, idempotencyKey, status: "PROCESSING" },
    });
  }

  async lockBillInquiry(
    inquiryId: string,
    customerId: string,
  ): Promise<LockBillInquiryDto> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{
          id: string;
          customer_id: string;
          service_id: string;
          bill_reference: string;
          bill_amount: Prisma.Decimal;
          fee_amount: Prisma.Decimal;
          total_amount: Prisma.Decimal;
          expires_at: Date;
        }>
      >(Prisma.sql`
        SELECT "id", "customer_id", "service_id", "bill_reference",
               "bill_amount", "fee_amount", "total_amount", "expires_at"
        FROM "bill_inquiries"
        WHERE "id" = ${inquiryId}
        FOR UPDATE
      `);

      const inquiry = rows[0];
      if (!inquiry) {
        throw new NotFoundError(
          "Bill inquiry not found",
          "BILL_INQUIRY_NOT_FOUND",
          { inquiryId },
        );
      }
      if (inquiry.customer_id !== customerId) {
        throw new ConflictError(
          "Bill inquiry belongs to a different customer",
          "BILL_INQUIRY_CUSTOMER_MISMATCH",
          { inquiryId, customerId },
        );
      }

      return {
        id: inquiry.id,
        customerId: inquiry.customer_id,
        serviceId: inquiry.service_id,
        billReference: inquiry.bill_reference,
        billAmount: inquiry.bill_amount.toString(),
        feeAmount: inquiry.fee_amount.toString(),
        totalAmount: inquiry.total_amount.toString(),
        expiresAt: inquiry.expires_at,
      };
    });
  }

  async getDailyUsedAmount(customerId: string, at = new Date()): Promise<string> {
    const dayStart = new Date(
      Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()),
    );
    const nextDayStart = new Date(dayStart);
    nextDayStart.setUTCDate(nextDayStart.getUTCDate() + 1);

    const usage = await this.prisma.payment.aggregate({
      where: {
        customerId,
        createdAt: { gte: dayStart, lt: nextDayStart },
        state: {
          in: [
            PaymentState.INITIATED,
            PaymentState.FUNDS_HELD,
            PaymentState.SENT_TO_BILLER,
            PaymentState.UNKNOWN,
            PaymentState.COMPLETED,
          ],
        },
      },
      _sum: { billAmount: true },
    });

    return usage._sum.billAmount?.toString() ?? "0.00";
  }

  async createPayment(record: CreatePaymentRecord): Promise<{ id: string }> {
    const id = randomUUID();
    const initialCause = record.failureReason ?? "Payment initiated";
    await this.prisma.$transaction(async (tx) => {
      await tx.payment.create({
        data: {
          id,
          inquiryId: record.inquiryId,
          customerId: record.customerId,
          agentId: record.agentId,
          idempotencyKey: record.idempotencyKey,
          billerCode: record.billerCode,
          serviceId: record.serviceId,
          billAmount: new Prisma.Decimal(record.billAmount),
          feeAmount: new Prisma.Decimal(record.feeAmount),
          totalAmount: new Prisma.Decimal(record.totalAmount),
          state: record.state,
          failureReason: record.failureReason,
        },
      });
      await tx.paymentStateHistory.create({
        data: {
          id: randomUUID(),
          paymentId: id,
          fromState: PaymentState.INITIATED,
          toState: record.state,
          cause: record.state === PaymentState.REJECTED
            ? initialCause
            : "Payment initiated",
          actorId: record.customerId,
        },
      });
      await tx.outboxEvent.create({
        data: {
          id: randomUUID(),
          aggregateType: "Payment",
          aggregateId: id,
          eventType: record.state === PaymentState.REJECTED
            ? PAYMENT_EVENT_TYPES.REJECTED
            : PAYMENT_EVENT_TYPES.INITIATED,
          payload: this.toJson({
            paymentId: id,
            customerId: record.customerId,
            billerCode: record.billerCode,
            serviceId: record.serviceId,
            billAmount: record.billAmount,
            feeAmount: record.feeAmount,
            totalAmount: record.totalAmount,
            reason: record.failureReason,
            fromState: null,
            toState: record.state,
          }),
        },
      });
    });

    return { id };
  }

  async transitionPayment(
    paymentId: string,
    nextState: PaymentState,
    cause: string,
    actorId: string,
    billerReference?: string,
    failureReason?: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!payment) {
        throw new NotFoundError("Payment not found", "PAYMENT_NOT_FOUND", { paymentId });
      }

      await tx.payment.update({
        where: { id: paymentId },
        data: {
          state: nextState,
          billerReference: billerReference ?? payment.billerReference,
          failureReason: failureReason ?? payment.failureReason,
        },
      });
      await tx.paymentStateHistory.create({
        data: {
          id: randomUUID(),
          paymentId,
          fromState: payment.state,
          toState: nextState,
          cause,
          actorId,
        },
      });
      await tx.outboxEvent.create({
        data: {
          id: randomUUID(),
          aggregateType: "Payment",
          aggregateId: paymentId,
          eventType: this.paymentEventType(nextState),
          payload: this.toJson({
            paymentId,
            customerId: payment.customerId,
            billerCode: payment.billerCode,
            serviceId: payment.serviceId,
            billAmount: payment.billAmount.toString(),
            feeAmount: payment.feeAmount.toString(),
            totalAmount: payment.totalAmount.toString(),
            fromState: payment.state,
            toState: nextState,
            billerReference: billerReference ?? payment.billerReference,
            failureReason: payment.failureReason ?? failureReason ?? cause,
            reason: payment.failureReason ?? failureReason ?? cause,
          }),
        },
      });
    });
  }

  async findPayment(paymentId: string): Promise<PaymentRecordDto | null> {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { inquiry: { select: { billReference: true } } },
    });
    return payment ? this.toPaymentDto(payment) : null;
  }

  async findPaymentByIdempotency(
    customerId: string,
    idempotencyKey: string,
  ): Promise<PaymentRecordDto | null> {
    const payment = await this.prisma.payment.findUnique({
      where: {
        customerId_idempotencyKey: {
          customerId,
          idempotencyKey,
        },
      },
      include: { inquiry: { select: { billReference: true } } },
    });
    return payment ? this.toPaymentDto(payment) : null;
  }

  async scheduleUnknownRetries(paymentId: string, now = new Date()): Promise<Date[]> {
    const delaysMinutes = await this.getUnknownRetryDelays();
    const scheduledAt = delaysMinutes.map((minutes) =>
      new Date(now.getTime() + minutes * 60 * 1000),
    );

    await this.prisma.retryAttempt.createMany({
      data: scheduledAt.map((at, index) => ({
        id: randomUUID(),
        paymentId,
        attemptNo: index + 1,
        scheduledAt: at,
        status: "PENDING",
      })),
      skipDuplicates: true,
    });

    return scheduledAt;
  }

  async claimBillerCallback(
    billerCode: string,
    callbackKey: string,
    payloadHash: string,
    paymentId?: string,
  ): Promise<boolean> {
    try {
      await this.prisma.billerCallbackEvent.create({
        data: {
          id: randomUUID(),
          billerCode,
          callbackKey,
          payloadHash,
          paymentId,
          outcome: "PROCESSING",
        },
      });
      return true;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return false;
      }
      throw error;
    }
  }

  async findByBillerReference(
    billerCode: string,
    billerReference: string,
  ): Promise<PaymentRecordDto | null> {
    const payment = await this.prisma.payment.findUnique({
      where: {
        billerCode_billerReference: {
          billerCode,
          billerReference,
        },
      },
    });
    return payment ? this.toPaymentDto(payment) : null;
  }

  async getUnknownRetryDelays(): Promise<number[]> {
    const config = await this.prisma.systemConfig.findUnique({
      where: { key: "payment.unknown_retry_delays_minutes" },
    });
    if (!config) {
      return [1, 5, 15];
    }
    const parsed = config.value
      .split(",")
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isInteger(value) && value > 0);
    return parsed.length === 3 ? parsed : [1, 5, 15];
  }

  async setUnknownRetryDelays(
    delays: number[],
    actorId: string,
  ): Promise<number[]> {
    if (
      delays.length !== 3 ||
      delays.some((delay) => !Number.isInteger(delay) || delay <= 0)
    ) {
      throw new ValidationError(
        "Unknown retry delays must contain exactly three positive minute values",
        "INVALID_RETRY_DELAYS",
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.systemConfig.upsert({
        where: { key: "payment.unknown_retry_delays_minutes" },
        create: {
          key: "payment.unknown_retry_delays_minutes",
          value: delays.join(","),
          description: "Unknown-payment retry delays in minutes",
          updatedBy: actorId,
        },
        update: {
          value: delays.join(","),
          updatedBy: actorId,
        },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId,
          actorRole: "ADMIN",
          action: "UNKNOWN_RETRY_DELAYS_UPDATED",
          targetEntity: "SystemConfig",
          referenceId: "payment.unknown_retry_delays_minutes",
          newValue: this.toJson({ delays }),
          reason: "Runtime Unknown-payment retry configuration updated",
          payloadHash: createHash("sha256")
            .update(JSON.stringify({ delays, actorId }))
            .digest("hex"),
        },
      });
    });

    return delays;
  }

  async listDueUnknownRetries(now: Date, limit: number): Promise<DueRetryAttemptDto[]> {
    return this.prisma.retryAttempt.findMany({
      where: {
        status: "PENDING",
        scheduledAt: { lte: now },
        payment: { state: "UNKNOWN" },
      },
      orderBy: [{ scheduledAt: "asc" }, { attemptNo: "asc" }],
      take: limit,
      select: { id: true, paymentId: true, attemptNo: true },
    });
  }

  async completeRetryAttempt(
    id: string,
    outcome: "SUCCEEDED" | "FAILED" | "EXHAUSTED",
    error?: string,
  ): Promise<void> {
    await this.prisma.retryAttempt.updateMany({
      where: { id, status: "PENDING" },
      data: { status: outcome, performedAt: new Date(), error },
    });
  }

  async exhaustPendingRetries(paymentId: string): Promise<void> {
    await this.prisma.retryAttempt.updateMany({
      where: { paymentId, status: "PENDING" },
      data: {
        status: "EXHAUSTED",
        performedAt: new Date(),
        error: "Payment was resolved before this retry became due",
      },
    });
  }

  private toPaymentDto(payment: {
    id: string;
    customerId: string;
    agentId: string | null;
    inquiryId: string | null;
    idempotencyKey: string;
    billerCode: string;
    serviceId: string;
    billAmount: Prisma.Decimal;
    feeAmount: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
    state: string;
    billerReference: string | null;
    failureReason: string | null;
    inquiry?: { billReference: string } | null;
  }): PaymentRecordDto {
    return {
      id: payment.id,
      customerId: payment.customerId,
      agentId: payment.agentId ?? undefined,
      inquiryId: payment.inquiryId ?? undefined,
      billReference: payment.inquiry?.billReference,
      idempotencyKey: payment.idempotencyKey,
      billerCode: payment.billerCode,
      serviceId: payment.serviceId,
      billAmount: payment.billAmount.toString(),
      feeAmount: payment.feeAmount.toString(),
      totalAmount: payment.totalAmount.toString(),
      state: payment.state as unknown as PaymentState,
      billerReference: payment.billerReference ?? undefined,
      failureReason: payment.failureReason ?? undefined,
    };
  }

  private toJson(value: unknown): Prisma.InputJsonValue {
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  }

  private paymentEventType(state: PaymentState): string {
    switch (state) {
      case PaymentState.COMPLETED: return PAYMENT_EVENT_TYPES.COMPLETED;
      case PaymentState.FAILED: return PAYMENT_EVENT_TYPES.FAILED;
      case PaymentState.UNKNOWN: return PAYMENT_EVENT_TYPES.UNKNOWN;
      case PaymentState.REFUNDED: return PAYMENT_EVENT_TYPES.REFUNDED;
      case PaymentState.REJECTED: return PAYMENT_EVENT_TYPES.REJECTED;
      case PaymentState.FUNDS_HELD: return PAYMENT_EVENT_TYPES.FUNDS_HELD;
      case PaymentState.SENT_TO_BILLER: return PAYMENT_EVENT_TYPES.SENT_TO_BILLER;
      case PaymentState.INITIATED: return PAYMENT_EVENT_TYPES.INITIATED;
    }
  }
}
