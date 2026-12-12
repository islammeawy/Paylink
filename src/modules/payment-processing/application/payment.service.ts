import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { ConflictError, NotFoundError, ValidationError } from "../../../shared/errors";
import { WALLET_SERVICE, type WalletService } from "../../accounts-wallet/application/wallet.port";
import { BILLER_CATALOG_SERVICE, type BillerCatalogService } from "../../biller-catalog/application/biller-catalog.port";
import { FEE_CALCULATOR, type FeeCalculator } from "../../fees-commissions/application/fee-calculator.port";
import { FRAUD_CHECKER, type FraudChecker } from "../../fraud-checks/application/fraud-checker.port";
import { BILLER_ADAPTER_PORT, type BillerAdapterPort } from "../../biller-integration/ports";
import { Payment, PaymentState } from "../domain";
import {
  PAYMENT_REPOSITORY,
  type PaymentRecordDto,
  type PaymentRepositoryPort,
} from "./payment.repository.port";
import type {
  PayBillCommand,
  PaymentDto,
  PaymentService,
} from "./payment.port";

@Injectable()
export class PaymentServiceImpl implements PaymentService {
  constructor(
    @Inject(PAYMENT_REPOSITORY)
    private readonly payments: PaymentRepositoryPort,
    @Inject(WALLET_SERVICE)
    private readonly wallet: WalletService,
    @Inject(BILLER_CATALOG_SERVICE)
    private readonly catalog: BillerCatalogService,
    @Inject(FEE_CALCULATOR)
    private readonly fees: FeeCalculator,
    @Inject(FRAUD_CHECKER)
    private readonly fraud: FraudChecker,
    @Inject(BILLER_ADAPTER_PORT)
    private readonly biller: BillerAdapterPort,
  ) {}

  async pay(command: PayBillCommand): Promise<PaymentDto> {
    const idempotencyKey = command.idempotencyKey.trim();
    if (!idempotencyKey) {
      throw new ValidationError("Idempotency key is required", "IDEMPOTENCY_KEY_REQUIRED");
    }

    const requestHash = this.hashPayload({
      customerId: command.customerId,
      walletId: command.walletId,
      inquiryId: command.inquiryId,
      agentId: command.agentId,
      agentWalletId: command.agentWalletId,
      billReference: command.billReference,
      inputs: command.inputs,
    });

    const idempotency = await this.payments.acquireIdempotency(
      command.customerId,
      idempotencyKey,
      requestHash,
    );

    if (idempotency.kind === "CONFLICT") {
      throw new ConflictError(
        "Idempotency key was already used with a different request",
        "IDEMPOTENCY_KEY_REUSED",
        { idempotencyKey },
      );
    }
    if (idempotency.kind === "REPLAY") {
      if (idempotency.paymentId) {
        const payment = await this.payments.findPayment(idempotency.paymentId);
        if (payment) {
          return this.toDto(payment);
        }
      }
      return this.toStoredResponse(idempotency.responsePayload);
    }
    if (idempotency.kind === "PROCESSING") {
      throw new ConflictError(
        "The original payment request is still processing",
        "PAYMENT_REQUEST_PROCESSING",
        { idempotencyKey },
      );
    }

    const inquiry = await this.payments.lockBillInquiry(
      command.inquiryId,
      command.customerId,
    );
    if (inquiry.expiresAt.getTime() <= Date.now()) {
      throw new ValidationError("Bill inquiry has expired", "BILL_INQUIRY_EXPIRED");
    }

    const service = await this.catalog.getServiceConfig(inquiry.serviceId);
    const fee = await this.fees.calculateFee({
      billerId: service.billerId,
      serviceId: service.serviceId,
      billAmount: inquiry.billAmount,
    });
    const account = await this.wallet.findAccount(command.customerId);

    const fraud = await this.fraud.evaluate({
      customerId: command.customerId,
      userTier: account.tier,
      billAmount: fee.totalAmount,
      dailyUsedAmount: "0",
    });

    const payment = new Payment({
      id: randomUUID(),
      customerId: command.customerId,
      agentId: command.agentId,
      inquiryId: inquiry.id,
      idempotencyKey,
      billerCode: service.billerCode,
      serviceId: service.serviceId,
      billAmount: fee.billAmount,
      feeAmount: fee.feeAmount,
      totalAmount: fee.totalAmount,
      state: PaymentState.INITIATED,
    });

    if (!fraud.allowed) {
      payment.transition(
        PaymentState.REJECTED,
        fraud.message ?? fraud.reasonCode ?? "Fraud check rejected payment",
        command.customerId,
      );
      const created = await this.payments.createPayment({
        customerId: payment.customerId,
        agentId: payment.agentId,
        inquiryId: inquiry.id,
        idempotencyKey,
        billerCode: payment.billerCode,
        serviceId: payment.serviceId,
        billAmount: payment.billAmount.toFixedString(),
        feeAmount: payment.feeAmount.toFixedString(),
        totalAmount: payment.totalAmount.toFixedString(),
        state: PaymentState.REJECTED,
      });
      await this.storeRejectedIdempotency(
        command.customerId,
        idempotencyKey,
        created.id,
        payment,
      );
      return this.toDto(await this.requirePayment(created.id), 422);
    }

    const created = await this.payments.createPayment({
      customerId: payment.customerId,
      agentId: payment.agentId,
      inquiryId: inquiry.id,
      idempotencyKey,
      billerCode: payment.billerCode,
      serviceId: payment.serviceId,
      billAmount: payment.billAmount.toFixedString(),
      feeAmount: payment.feeAmount.toFixedString(),
      totalAmount: payment.totalAmount.toFixedString(),
      state: PaymentState.INITIATED,
    });

    await this.payments.storeIdempotencyResponse(
      command.customerId,
      idempotencyKey,
      created.id,
      "PROCESSING",
      { paymentId: created.id, state: "INITIATED" },
    );

    await this.wallet.hold(
      {
        walletId: command.walletId,
        amount: payment.totalAmount.toFixedString(),
        paymentId: created.id,
      },
      {
        actorId: command.customerId,
        actorRole: account.role,
        reason: "Reserve funds for bill payment",
      },
    );

    payment.transition(
      PaymentState.FUNDS_HELD,
      "Available balance reserved",
      command.customerId,
    );
    await this.payments.transitionPayment(
      created.id,
      PaymentState.FUNDS_HELD,
      "Available balance reserved",
      command.customerId,
    );

    payment.transition(
      PaymentState.SENT_TO_BILLER,
      "Payment submitted to biller adapter",
      "SYSTEM",
    );
    await this.payments.transitionPayment(
      created.id,
      PaymentState.SENT_TO_BILLER,
      "Payment submitted to biller adapter",
      "SYSTEM",
    );

    const outcome = await this.biller.pay({
      billerCode: payment.billerCode,
      paymentReference: created.id,
      billReference: inquiry.billReference,
      amount: payment.billAmount.toFixedString(),
    });

    if (outcome.status === "CONFIRMED") {
      payment.transition(
        PaymentState.COMPLETED,
        "Biller confirmed payment",
        "SYSTEM",
      );
      payment.billerReference = outcome.billerReference;

      let commissionAmount: string | undefined;
      if (command.agentId && command.agentWalletId) {
        const commission = await this.fees.calculateAgentCommission({
          feeAmount: payment.feeAmount.toFixedString(),
        });
        commissionAmount = commission.commissionAmount;
      }

      await this.wallet.capture(
        {
          walletId: command.walletId,
          totalAmount: payment.totalAmount.toFixedString(),
          billAmount: payment.billAmount.toFixedString(),
          feeAmount: payment.feeAmount.toFixedString(),
          paymentId: created.id,
          agentWalletId: command.agentWalletId,
          commissionAmount,
        },
        {
          actorId: command.customerId,
          actorRole: account.role,
          reason: "Biller confirmed payment",
        },
      );

      await this.payments.transitionPayment(
        created.id,
        PaymentState.COMPLETED,
        "Biller confirmed payment",
        "SYSTEM",
        outcome.billerReference,
      );
      const completed = await this.requirePayment(created.id);
      await this.storeCompletedIdempotency(
        command.customerId,
        idempotencyKey,
        created.id,
        completed,
      );
      return this.toDto(completed, 200);
    }

    if (outcome.status === "REFUSED") {
      payment.transition(
        PaymentState.FAILED,
        outcome.message,
        "SYSTEM",
      );
      await this.wallet.release(
        {
          walletId: command.walletId,
          amount: payment.totalAmount.toFixedString(),
          paymentId: created.id,
          reason: outcome.message,
        },
        {
          actorId: command.customerId,
          actorRole: account.role,
          reason: outcome.message,
        },
      );
      await this.payments.transitionPayment(
        created.id,
        PaymentState.FAILED,
        outcome.message,
        "SYSTEM",
        outcome.billerReference,
        outcome.reasonCode,
      );
      await this.payments.transitionPayment(
        created.id,
        PaymentState.REFUNDED,
        "Held funds released after biller refusal",
        "SYSTEM",
      );
      const refunded = await this.requirePayment(created.id);
      await this.storeCompletedIdempotency(
        command.customerId,
        idempotencyKey,
        created.id,
        refunded,
      );
      return this.toDto(refunded, 422);
    }

    payment.transition(
      PaymentState.UNKNOWN,
      outcome.message,
      "SYSTEM",
    );
    await this.payments.transitionPayment(
      created.id,
      PaymentState.UNKNOWN,
      outcome.message,
      "SYSTEM",
      outcome.billerReference,
    );
    const unknown = await this.requirePayment(created.id);
    await this.payments.scheduleUnknownRetries(created.id);
    await this.storeCompletedIdempotency(
      command.customerId,
      idempotencyKey,
      created.id,
      unknown,
    );
    return this.toDto(unknown, 202);
  }

  async getPayment(paymentId: string): Promise<PaymentDto> {
    return this.toDto(await this.requirePayment(paymentId));
  }

  async resolveUnknown(
    paymentId: string,
    outcome: "CONFIRMED" | "REFUSED",
    billerReference?: string,
    reason?: string,
  ): Promise<PaymentDto> {
    const record = await this.requirePayment(paymentId);
    if (record.state !== PaymentState.UNKNOWN) {
      throw new ValidationError(
        "Only UNKNOWN payments can be resolved later",
        "INVALID_PAYMENT_RESOLUTION",
        { paymentId, state: record.state },
      );
    }

    if (outcome === "CONFIRMED") {
      const account = await this.wallet.findAccount(record.customerId);
      await this.wallet.capture(
        {
          walletId: account.walletId!,
          totalAmount: record.totalAmount,
          billAmount: record.billAmount,
          feeAmount: record.feeAmount,
          paymentId,
        },
        {
          actorId: "SYSTEM",
          actorRole: "SUPPORT",
          reason: "Unknown payment later confirmed",
        },
      );
      await this.payments.transitionPayment(
        paymentId,
        PaymentState.COMPLETED,
        "Unknown payment later confirmed",
        "SYSTEM",
        billerReference,
      );
    } else {
      await this.payments.transitionPayment(
        paymentId,
        PaymentState.FAILED,
        reason ?? "Unknown payment later refused",
        "SYSTEM",
        billerReference,
        reason,
      );
      const failed = await this.requirePayment(paymentId);
      const account = await this.wallet.findAccount(failed.customerId);
      await this.wallet.release(
        {
          walletId: account.walletId!,
          amount: failed.totalAmount,
          paymentId,
          reason: reason ?? "Unknown payment later refused",
        },
        {
          actorId: "SYSTEM",
          actorRole: "SUPPORT",
          reason: reason ?? "Unknown payment later refused",
        },
      );
      await this.payments.transitionPayment(
        paymentId,
        PaymentState.REFUNDED,
        "Held funds released after definitive failure",
        "SYSTEM",
      );
    }

    return this.toDto(await this.requirePayment(paymentId));
  }

  async handleBillerCallback(
    billerCode: string,
    callbackKey: string,
    payload: unknown,
  ): Promise<{ duplicate: boolean; payment?: PaymentDto }> {
    if (!callbackKey.trim()) {
      throw new ValidationError("Callback key is required", "BILLER_CALLBACK_KEY_REQUIRED");
    }
    const payloadHash = this.hashPayload(payload);
    const value = (payload ?? {}) as Record<string, unknown>;
    const paymentReference =
      typeof value.paymentReference === "string"
        ? value.paymentReference
        : typeof value.paymentId === "string"
          ? value.paymentId
          : undefined;

    const claimed = await this.payments.claimBillerCallback(
      billerCode,
      callbackKey,
      payloadHash,
      paymentReference,
    );
    if (!claimed) {
      return { duplicate: true };
    }

    const callback = await this.biller.handleCallback(callbackKey, {
      ...(typeof payload === "object" && payload ? payload as Record<string, unknown> : {}),
      billerCode,
    });
    if (callback.duplicate || callback.paymentOutcome.status === "UNKNOWN") {
      return callback.duplicate ? { duplicate: true } : { duplicate: false };
    }

    if (!paymentReference) {
      throw new ValidationError(
        "Callback must identify a PayLink payment",
        "BILLER_CALLBACK_PAYMENT_REQUIRED",
      );
    }
    const payment = await this.resolveUnknown(
      paymentReference,
      callback.paymentOutcome.status === "CONFIRMED" ? "CONFIRMED" : "REFUSED",
      callback.paymentOutcome.billerReference,
      callback.paymentOutcome.status === "REFUSED"
        ? callback.paymentOutcome.reasonCode
        : undefined,
    );
    return { duplicate: false, payment };
  }

  async findByBillerReference(
    billerCode: string,
    billerReference: string,
  ): Promise<PaymentDto | null> {
    const payment = await this.payments.findByBillerReference(
      billerCode,
      billerReference,
    );
    return payment ? this.toDto(payment) : null;
  }

  async getUnknownRetryDelays(): Promise<number[]> {
    return this.payments.getUnknownRetryDelays();
  }

  async setUnknownRetryDelays(
    delays: number[],
    actorId: string,
  ): Promise<number[]> {
    return this.payments.setUnknownRetryDelays(delays, actorId);
  }

  private async storeRejectedIdempotency(
    customerId: string,
    idempotencyKey: string,
    paymentId: string,
    payment: Payment,
  ): Promise<void> {
    await this.payments.storeIdempotencyResponse(
      customerId,
      idempotencyKey,
      paymentId,
      "COMPLETED",
      this.toDtoRecord(payment, 422),
    );
  }

  private async storeCompletedIdempotency(
    customerId: string,
    idempotencyKey: string,
    paymentId: string,
    payment: PaymentRecordDto,
  ): Promise<void> {
    await this.payments.storeIdempotencyResponse(
      customerId,
      idempotencyKey,
      paymentId,
      "COMPLETED",
      this.toDto(payment),
    );
  }

  private async requirePayment(paymentId: string): Promise<PaymentRecordDto> {
    const payment = await this.payments.findPayment(paymentId);
    if (!payment) {
      throw new NotFoundError("Payment not found", "PAYMENT_NOT_FOUND", { paymentId });
    }
    return payment;
  }

  private toDto(payment: PaymentRecordDto, httpStatus?: 200 | 202 | 422): PaymentDto {
    return {
      id: payment.id,
      customerId: payment.customerId,
      inquiryId: payment.inquiryId,
      idempotencyKey: payment.idempotencyKey,
      billerCode: payment.billerCode,
      serviceId: payment.serviceId,
      billAmount: payment.billAmount,
      feeAmount: payment.feeAmount,
      totalAmount: payment.totalAmount,
      state: payment.state,
      billerReference: payment.billerReference,
      failureReason: payment.failureReason,
      httpStatus:
        httpStatus ??
        (payment.state === PaymentState.COMPLETED
          ? 200
          : payment.state === PaymentState.UNKNOWN
            ? 202
            : payment.state === PaymentState.REJECTED ||
                payment.state === PaymentState.FAILED ||
                payment.state === PaymentState.REFUNDED
              ? 422
              : 202),
    };
  }

  private toDtoRecord(payment: Payment, httpStatus: 200 | 202 | 422): PaymentDto {
    return {
      id: payment.id,
      customerId: payment.customerId,
      inquiryId: payment.inquiryId,
      idempotencyKey: payment.idempotencyKey,
      billerCode: payment.billerCode,
      serviceId: payment.serviceId,
      billAmount: payment.billAmount.toFixedString(),
      feeAmount: payment.feeAmount.toFixedString(),
      totalAmount: payment.totalAmount.toFixedString(),
      state: payment.state,
      billerReference: payment.billerReference,
      failureReason: payment.failureReason,
      httpStatus,
    };
  }

  private toStoredResponse(payload: unknown): PaymentDto {
    if (!payload || typeof payload !== "object") {
      throw new ConflictError(
        "Stored idempotency response is unavailable",
        "IDEMPOTENCY_RESPONSE_UNAVAILABLE",
      );
    }
    const value = payload as Partial<PaymentDto>;
    if (!value.id || !value.state) {
      throw new ConflictError(
        "Stored idempotency response is invalid",
        "IDEMPOTENCY_RESPONSE_UNAVAILABLE",
      );
    }
    return value as PaymentDto;
  }

  private hashPayload(payload: unknown): string {
    return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  }
}
