import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { ConflictError, NotFoundError, ValidationError } from "../../../shared/errors";
import {
  PAYMENT_EVENT_TYPES,
  type PayLinkDomainEvent,
} from "../../../shared/events";
import { WALLET_SERVICE, type WalletService } from "../../accounts-wallet/application/wallet.port";
import { BILLER_CATALOG_SERVICE, type BillerCatalogService } from "../../biller-catalog/application/biller-catalog.port";
import { FEE_CALCULATOR, type FeeCalculator } from "../../fees-commissions/application/fee-calculator.port";
import { FRAUD_CHECKER, type FraudChecker } from "../../fraud-checks/application/fraud-checker.port";
import {
  BILLER_ADAPTER_PORT,
  type BillerAdapterPort,
  type BillerPaymentOutcome,
} from "../../biller-integration/ports";
import { Payment, PaymentState } from "../domain";
import {
  PAYMENT_EVENT_PUBLISHER_PORT,
  type PaymentEventPublisherPort,
} from "./payment-event-publisher.port";
import {
  PAYMENT_REPOSITORY,
  type PaymentRecordDto,
  type PaymentRepositoryPort,
} from "./payment.repository.port";
import type {
  BillInquiryDto,
  CreateInquiryCommand,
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
    @Inject(PAYMENT_EVENT_PUBLISHER_PORT)
    private readonly eventPublisher: PaymentEventPublisherPort,
  ) {}

  async createInquiry(command: CreateInquiryCommand): Promise<BillInquiryDto> {
    await this.wallet.findAccount(command.customerId);

    const service = await this.catalog.getServiceConfigByCode(
      command.billerCode,
      command.serviceCode,
    );

    const initialCheck = await this.catalog.validatePaymentInput({
      serviceId: service.serviceId,
      inputs: command.inputs,
      amount: command.amount,
    });
    if (!initialCheck.valid) {
      throw new ValidationError(
        "Payment inputs do not satisfy the biller service requirements",
        "INVALID_PAYMENT_INPUT",
        { errors: initialCheck.errors ?? [] },
      );
    }

    const outcome = await this.biller.inquire({
      billerCode: service.billerCode,
      billReference: command.billReference,
    });
    if (outcome.billerStatus === "NOT_FOUND") {
      throw new NotFoundError(
        "Bill reference was not found at biller",
        "BILL_REFERENCE_NOT_FOUND",
        { billerCode: service.billerCode, billReference: command.billReference },
      );
    }
    if (outcome.billerStatus === "PAID") {
      throw new ConflictError(
        "Bill is already paid",
        "BILL_ALREADY_PAID",
        { billerCode: service.billerCode, billReference: command.billReference },
      );
    }

    const billAmount =
      command.amount !== undefined && command.amount.trim() !== ""
        ? command.amount.trim()
        : outcome.billAmount;

    if (!command.amount?.trim()) {
      const amountCheck = await this.catalog.validatePaymentInput({
        serviceId: service.serviceId,
        inputs: command.inputs,
        amount: billAmount,
      });
      if (!amountCheck.valid) {
        throw new ValidationError(
          "Biller returned an amount outside the allowed service bounds",
          "INVALID_BILL_AMOUNT",
          { errors: amountCheck.errors ?? [] },
        );
      }
    }

    const fee = await this.fees.calculateFee({
      billerId: service.billerId,
      serviceId: service.serviceId,
      billAmount,
    });

    const created = await this.payments.createBillInquiry({
      customerId: command.customerId,
      serviceId: service.serviceId,
      billReference: command.billReference,
      billAmount: fee.billAmount,
      feeAmount: fee.feeAmount,
      totalAmount: fee.totalAmount,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });

    return {
      id: created.id,
      customerId: created.customerId,
      billerCode: service.billerCode,
      serviceId: service.serviceId,
      serviceCode: service.serviceCode,
      billReference: created.billReference,
      billAmount: created.billAmount,
      feeAmount: created.feeAmount,
      totalAmount: created.totalAmount,
      expiresAt: created.expiresAt.toISOString(),
    };
  }

  async getInquiry(inquiryId: string): Promise<BillInquiryDto> {
    const found = await this.payments.findBillInquiry(inquiryId);
    if (!found) {
      throw new NotFoundError(
        "Bill inquiry not found",
        "BILL_INQUIRY_NOT_FOUND",
        { inquiryId },
      );
    }
    const service = await this.catalog.getServiceConfig(found.serviceId);
    return {
      id: found.id,
      customerId: found.customerId,
      billerCode: service.billerCode,
      serviceId: found.serviceId,
      serviceCode: service.serviceCode,
      billReference: found.billReference,
      billAmount: found.billAmount,
      feeAmount: found.feeAmount,
      totalAmount: found.totalAmount,
      expiresAt: found.expiresAt.toISOString(),
    };
  }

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

    const inquiry = await this.payments.lockBillInquiry(
      command.inquiryId,
      command.customerId,
    );
    if (inquiry.expiresAt.getTime() <= Date.now()) {
      throw new ValidationError("Bill inquiry has expired", "BILL_INQUIRY_EXPIRED");
    }
    if (command.billReference !== inquiry.billReference) {
      throw new ValidationError("Bill reference does not match the inquiry", "BILL_REFERENCE_MISMATCH");
    }

    const service = await this.catalog.getServiceConfig(inquiry.serviceId);
    const inputCheck = await this.catalog.validatePaymentInput({
      serviceId: service.serviceId,
      inputs: command.inputs,
      amount: inquiry.billAmount,
    });
    if (!inputCheck.valid) {
      throw new ValidationError(
        "Payment inputs do not satisfy the biller service requirements",
        "INVALID_PAYMENT_INPUT",
        { errors: inputCheck.errors ?? [] },
      );
    }
    const fee = await this.fees.calculateFee({
      billerId: service.billerId,
      serviceId: service.serviceId,
      billAmount: inquiry.billAmount,
    });
    const account = await this.wallet.findAccount(command.customerId);
    const dailyUsedAmount = await this.payments.getDailyUsedAmount(
      command.customerId,
    );

    const fraud = await this.fraud.evaluate({
      customerId: command.customerId,
      userTier: account.tier,
      billAmount: fee.billAmount,
      dailyUsedAmount,
    });

    // Perform read-only validation first, so rejected requests never leave an orphaned
    // PROCESSING idempotency row. Acquire the key immediately before any payment write.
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
        const existing = await this.payments.findPayment(idempotency.paymentId);
        if (existing) return this.toDto(existing);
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
        failureReason: fraud.message ?? fraud.reasonCode ?? "Fraud check rejected payment",
      });
      await this.storeRejectedIdempotency(
        command.customerId,
        idempotencyKey,
        created.id,
        payment,
      );
      await this.publishEvent(PAYMENT_EVENT_TYPES.REJECTED, created.id, {
        paymentId: created.id,
        customerId: payment.customerId,
        reasonCode: fraud.reasonCode ?? "FRAUD_POLICY_REJECTED",
        reason: fraud.message ?? "Fraud check rejected payment",
        rejectedAt: new Date().toISOString(),
      });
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

    let outcome: BillerPaymentOutcome;
    try {
      outcome = await this.biller.pay({
        billerCode: payment.billerCode,
        paymentReference: created.id,
        billReference: inquiry.billReference,
        amount: payment.billAmount.toFixedString(),
      });
    } catch (error) {
      outcome = {
        status: "UNKNOWN" as const,
        message: error instanceof Error ? error.message : "Biller request outcome is unknown",
      };
    }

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
      await this.publishEvent(PAYMENT_EVENT_TYPES.COMPLETED, created.id, {
        paymentId: created.id,
        customerId: payment.customerId,
        agentId: payment.agentId,
        billerId: service.billerId,
        billerCode: payment.billerCode,
        serviceId: payment.serviceId,
        billReference: inquiry.billReference,
        billAmount: payment.billAmount.toFixedString(),
        feeAmount: payment.feeAmount.toFixedString(),
        totalAmount: payment.totalAmount.toFixedString(),
        commissionAmount,
        billerTransactionRef: outcome.billerReference,
        completedAt: new Date().toISOString(),
      });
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
        outcome.message,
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
      await this.publishEvent(PAYMENT_EVENT_TYPES.FAILED, created.id, {
        paymentId: created.id,
        customerId: payment.customerId,
        billerId: service.billerId,
        billerCode: payment.billerCode,
        serviceId: payment.serviceId,
        billAmount: payment.billAmount.toFixedString(),
        feeAmount: payment.feeAmount.toFixedString(),
        totalAmount: payment.totalAmount.toFixedString(),
        errorCode: outcome.reasonCode,
        failureReason: outcome.message,
        failedAt: new Date().toISOString(),
      });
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
    await this.payments.scheduleUnknownRetries(created.id, new Date());
    await this.publishEvent(PAYMENT_EVENT_TYPES.UNKNOWN, created.id, {
      paymentId: created.id,
      customerId: payment.customerId,
      billerCode: payment.billerCode,
      serviceId: payment.serviceId,
      totalAmount: payment.totalAmount.toFixedString(),
      timeoutSeconds: 10,
      markedUnknownAt: new Date().toISOString(),
    });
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
      if (!account.walletId) {
        throw new NotFoundError("Customer wallet not found", "WALLET_NOT_FOUND");
      }
      await this.wallet.capture(
        {
          walletId: account.walletId,
          totalAmount: record.totalAmount,
          billAmount: record.billAmount,
          feeAmount: record.feeAmount,
          paymentId,
        },
        { actorId: "SYSTEM", actorRole: "SUPPORT", reason: "Biller later confirmed payment" },
      );
      await this.payments.transitionPayment(
        paymentId,
        PaymentState.COMPLETED,
        "Unknown payment later confirmed",
        "SYSTEM",
        billerReference,
      );
    } else {
      const account = await this.wallet.findAccount(record.customerId);
      if (!account.walletId) {
        throw new NotFoundError("Customer wallet not found", "WALLET_NOT_FOUND");
      }
      await this.wallet.release(
        {
          walletId: account.walletId,
          amount: record.totalAmount,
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
        PaymentState.FAILED,
        reason ?? "Unknown payment later refused",
        "SYSTEM",
        billerReference,
        reason,
      );
      await this.payments.transitionPayment(
        paymentId,
        PaymentState.REFUNDED,
        "Held funds released after definitive failure",
        "SYSTEM",
      );
    }
    await this.payments.exhaustPendingRetries(paymentId);
    const resolved = await this.requirePayment(paymentId);
    await this.publishResolvedEvent(resolved, outcome, reason, billerReference);
    return this.toDto(resolved);
  }

  async processDueRetries(now = new Date(), limit = 100): Promise<number> {
    const due = await this.payments.listDueUnknownRetries(now, limit);
    for (const attempt of due) {
      const payment = await this.requirePayment(attempt.paymentId);
      try {
        const outcome = await this.biller.queryStatus(payment.billerCode, payment.id);
        if (outcome.status === "CONFIRMED") {
          await this.resolveUnknown(payment.id, "CONFIRMED", outcome.billerReference);
          await this.payments.completeRetryAttempt(attempt.id, "SUCCEEDED");
        } else if (outcome.status === "REFUSED") {
          await this.resolveUnknown(payment.id, "REFUSED", outcome.billerReference, outcome.message);
          await this.payments.completeRetryAttempt(attempt.id, "SUCCEEDED");
        } else {
          await this.payments.completeRetryAttempt(
            attempt.id,
            attempt.attemptNo === 3 ? "EXHAUSTED" : "FAILED",
            outcome.message,
          );
        }
      } catch (error) {
        await this.payments.completeRetryAttempt(
          attempt.id,
          attempt.attemptNo === 3 ? "EXHAUSTED" : "FAILED",
          error instanceof Error ? error.message : "Retry query failed",
        );
      }
    }
    return due.length;
  }

  private async publishResolvedEvent(
    payment: PaymentRecordDto,
    outcome: "CONFIRMED" | "REFUSED",
    reason?: string,
    billerReference?: string,
  ): Promise<void> {
    const service = await this.catalog.getServiceConfig(payment.serviceId);
    if (outcome === "CONFIRMED") {
      await this.publishEvent(PAYMENT_EVENT_TYPES.COMPLETED, payment.id, {
        paymentId: payment.id,
        customerId: payment.customerId,
        agentId: payment.agentId,
        billerId: service.billerId,
        billerCode: payment.billerCode,
        serviceId: payment.serviceId,
        billReference: payment.billReference ?? "",
        billAmount: payment.billAmount,
        feeAmount: payment.feeAmount,
        totalAmount: payment.totalAmount,
        billerTransactionRef: billerReference,
        completedAt: new Date().toISOString(),
      });
    } else {
      await this.publishEvent(PAYMENT_EVENT_TYPES.FAILED, payment.id, {
        paymentId: payment.id,
        customerId: payment.customerId,
        billerId: service.billerId,
        billerCode: payment.billerCode,
        serviceId: payment.serviceId,
        billAmount: payment.billAmount,
        feeAmount: payment.feeAmount,
        totalAmount: payment.totalAmount,
        failureReason: reason ?? "Biller refused payment",
        failedAt: new Date().toISOString(),
      });
    }
  }

  private async publishEvent(
    eventType: string,
    paymentId: string,
    payload: unknown,
  ): Promise<void> {
    const occurredAt = new Date().toISOString();
    await this.eventPublisher.publish({
      eventId: randomUUID(),
      eventType,
      occurredAt,
      correlationId: paymentId,
      aggregateId: paymentId,
      aggregateType: "Payment",
      payload,
    } as PayLinkDomainEvent);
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
