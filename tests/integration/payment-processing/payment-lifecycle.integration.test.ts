import { Money } from "../../../src/shared/money";
import {
  PAYMENT_EVENT_TYPES,
  type PayLinkDomainEvent,
} from "../../../src/shared/events";
import type { WalletService } from "../../../src/modules/accounts-wallet/application/wallet.port";
import type { BillerCatalogService } from "../../../src/modules/biller-catalog/application/biller-catalog.port";
import type { FeeCalculator } from "../../../src/modules/fees-commissions/application/fee-calculator.port";
import type { FraudChecker } from "../../../src/modules/fraud-checks/application/fraud-checker.port";
import type {
  BillerAdapterPort,
  BillerPaymentOutcome,
} from "../../../src/modules/biller-integration/ports";
import {
  PaymentState,
  PaymentStateMachine,
} from "../../../src/modules/payment-processing/domain";
import type {
  CreateBillInquiryRecord,
  CreatePaymentRecord,
  DueRetryAttemptDto,
  IdempotencyAcquireResult,
  LockBillInquiryDto,
  PaymentRecordDto,
  PaymentRepositoryPort,
} from "../../../src/modules/payment-processing/application/payment.repository.port";
import type { PayBillCommand } from "../../../src/modules/payment-processing/application/payment.port";
import { PaymentServiceImpl } from "../../../src/modules/payment-processing/application/payment.service";
import {
  NotificationServiceImpl,
} from "../../../src/modules/notifications/application/notification.service";
import type {
  NotificationDeliveryPort,
  NotificationLogInput,
  NotificationLogRecord,
  NotificationRepositoryPort,
  PaymentOutboxRecord,
} from "../../../src/modules/notifications/application/notification.port";

const PAYMENT_COMMAND: PayBillCommand = {
  customerId: "customer-1",
  walletId: "wallet-1",
  inquiryId: "inquiry-1",
  idempotencyKey: "payment-key-1",
  billReference: "account-ref-1",
  inputs: { accountNumber: "123456" },
};

const INQUIRY: LockBillInquiryDto = {
  id: "inquiry-1",
  customerId: "customer-1",
  serviceId: "service-1",
  billReference: "account-ref-1",
  billAmount: "20.00",
  feeAmount: "1.00",
  totalAmount: "21.00",
  expiresAt: new Date("2027-01-01T00:00:00.000Z"),
};

interface StoredIdempotency {
  requestHash: string;
  status: "PROCESSING" | "COMPLETED" | "FAILED";
  paymentId?: string;
  responsePayload?: unknown;
}

class InMemoryPaymentRepository implements PaymentRepositoryPort {
  readonly payments = new Map<string, PaymentRecordDto>();
  readonly inquiries = new Map<string, LockBillInquiryDto>();
  readonly histories = new Map<string, Array<{ fromState: PaymentState; toState: PaymentState }>>();
  readonly idempotency = new Map<string, StoredIdempotency>();
  readonly retrySchedule: Array<{ paymentId: string; scheduledAt: Date }> = [];
  readonly completedRetries: Array<{ id: string; outcome: string }> = [];
  retryScheduleStart?: Date;
  dueRetries: DueRetryAttemptDto[] = [];
  createPaymentCount = 0;
  private sequence = 0;
  private readonly claimedCallbacks = new Set<string>();

  async createBillInquiry(record: CreateBillInquiryRecord): Promise<LockBillInquiryDto> {
    const inquiry: LockBillInquiryDto = {
      id: `inq-${++this.sequence}`,
      customerId: record.customerId,
      serviceId: record.serviceId,
      billReference: record.billReference,
      billAmount: record.billAmount,
      feeAmount: record.feeAmount,
      totalAmount: record.totalAmount,
      expiresAt: record.expiresAt,
    };
    this.inquiries.set(inquiry.id, inquiry);
    return inquiry;
  }

  async findBillInquiry(inquiryId: string): Promise<LockBillInquiryDto | null> {
    return this.inquiries.get(inquiryId) ?? null;
  }

  async claimBillerCallback(
    billerCode: string,
    callbackKey: string,
  ): Promise<boolean> {
    const key = `${billerCode}:${callbackKey}`;
    if (this.claimedCallbacks.has(key)) {
      return false;
    }
    this.claimedCallbacks.add(key);
    return true;
  }

  async getUnknownRetryDelays(): Promise<number[]> {
    return [1, 5, 15];
  }

  async setUnknownRetryDelays(delays: number[]): Promise<number[]> {
    return delays;
  }

  async findByBillerReference(
    billerCode: string,
    billerReference: string,
  ): Promise<PaymentRecordDto | null> {
    for (const payment of this.payments.values()) {
      if (payment.billerCode === billerCode && payment.billerReference === billerReference) {
        return payment;
      }
    }
    return null;
  }

  async acquireIdempotency(
    customerId: string,
    idempotencyKey: string,
    requestHash: string,
  ): Promise<IdempotencyAcquireResult> {
    const key = `${customerId}:${idempotencyKey}`;
    const existing = this.idempotency.get(key);
    if (!existing) {
      this.idempotency.set(key, { requestHash, status: "PROCESSING" });
      return { kind: "NEW", requestHash };
    }
    if (existing.requestHash !== requestHash) {
      return { kind: "CONFLICT", requestHash: existing.requestHash };
    }
    if (existing.status === "PROCESSING") {
      return { kind: "PROCESSING", requestHash, paymentId: existing.paymentId };
    }
    return {
      kind: "REPLAY",
      requestHash,
      paymentId: existing.paymentId,
      responsePayload: existing.responsePayload,
    };
  }

  async storeIdempotencyResponse(
    customerId: string,
    idempotencyKey: string,
    paymentId: string,
    status: "PROCESSING" | "COMPLETED" | "FAILED",
    responsePayload: unknown,
  ): Promise<void> {
    const key = `${customerId}:${idempotencyKey}`;
    const current = this.idempotency.get(key);
    this.idempotency.set(key, {
      requestHash: current?.requestHash ?? "callback-hash",
      status,
      paymentId,
      responsePayload,
    });
  }

  async releaseProcessingIdempotency(customerId: string, idempotencyKey: string): Promise<void> {
    const key = `${customerId}:${idempotencyKey}`;
    if (this.idempotency.get(key)?.status === "PROCESSING") this.idempotency.delete(key);
  }

  async lockBillInquiry(): Promise<LockBillInquiryDto> {
    return INQUIRY;
  }

  async getDailyUsedAmount(): Promise<string> {
    return "0.00";
  }

  async createPayment(record: CreatePaymentRecord): Promise<{ id: string }> {
    this.createPaymentCount += 1;
    const id = `payment-${++this.sequence}`;
    this.payments.set(id, {
      ...record,
      id,
      inquiryId: record.inquiryId,
    });
    this.histories.set(id, [{ fromState: PaymentState.INITIATED, toState: record.state }]);
    return { id };
  }

  async transitionPayment(
    paymentId: string,
    nextState: PaymentState,
    _cause: string,
    _actorId: string,
    billerReference?: string,
    failureReason?: string,
  ): Promise<void> {
    const payment = this.payments.get(paymentId);
    if (!payment) throw new Error(`Missing payment ${paymentId}`);
    PaymentStateMachine.requireTransition(payment.state, nextState);
    this.histories.get(paymentId)?.push({ fromState: payment.state, toState: nextState });
    this.payments.set(paymentId, {
      ...payment,
      state: nextState,
      billerReference: billerReference ?? payment.billerReference,
      failureReason: failureReason ?? payment.failureReason,
    });
  }

  async findPayment(paymentId: string): Promise<PaymentRecordDto | null> {
    return this.payments.get(paymentId) ?? null;
  }

  async findPaymentByIdempotency(
    customerId: string,
    idempotencyKey: string,
  ): Promise<PaymentRecordDto | null> {
    const id = this.idempotency.get(`${customerId}:${idempotencyKey}`)?.paymentId;
    return id ? this.findPayment(id) : null;
  }

  async scheduleUnknownRetries(paymentId: string, from: Date): Promise<void> {
    this.retryScheduleStart = from;
    for (const delay of [60_000, 5 * 60_000, 15 * 60_000]) {
      this.retrySchedule.push({ paymentId, scheduledAt: new Date(from.getTime() + delay) });
    }
  }

  async listDueUnknownRetries(_now: Date, limit: number): Promise<DueRetryAttemptDto[]> {
    return this.dueRetries.splice(0, limit);
  }

  async completeRetryAttempt(
    id: string,
    outcome: "SUCCEEDED" | "FAILED" | "EXHAUSTED",
  ): Promise<void> {
    this.completedRetries.push({ id, outcome });
  }

  async exhaustPendingRetries(): Promise<void> {}
}

class InMemoryNotificationRepository implements NotificationRepositoryPort {
  readonly outbox: PaymentOutboxRecord[] = [];
  readonly published = new Set<string>();
  readonly notifications = new Map<string, NotificationLogRecord & { updatedAt: Date }>();

  enqueue(event: PayLinkDomainEvent): void {
    this.outbox.push({
      id: event.eventId,
      aggregateId: event.aggregateId,
      eventType: event.eventType,
      payload: event.payload,
      createdAt: new Date(event.occurredAt),
    });
  }

  async listPendingPaymentEvents(limit: number): Promise<PaymentOutboxRecord[]> {
    return this.outbox.filter((event) => !this.published.has(event.id)).slice(0, limit);
  }

  async markPaymentEventPublished(eventId: string): Promise<void> {
    this.published.add(eventId);
  }

  async prepareNotification(input: NotificationLogInput): Promise<boolean> {
    const existing = this.notifications.get(input.notificationId);
    if (existing) return false;
    this.notifications.set(input.notificationId, {
      ...input,
      attempts: 0,
      status: "PENDING",
      updatedAt: new Date(),
    });
    return true;
  }

  async claimDueNotifications(
    _now: Date,
    _retryDelayMs: number,
    limit: number,
  ): Promise<NotificationLogRecord[]> {
    const due = [...this.notifications.values()]
      .filter((notification) =>
        notification.status === "PENDING" || notification.status === "FAILED",
      )
      .filter((notification) => notification.attempts < 3)
      .slice(0, limit);
    return due.map((notification) => {
      const claimed = { ...notification, attempts: notification.attempts + 1 };
      this.notifications.set(notification.notificationId, {
        ...claimed,
        updatedAt: new Date(),
      });
      return claimed;
    });
  }

  async finishNotification(
    notificationId: string,
    status: "SENT" | "FAILED" | "UNDELIVERED",
    lastError?: string,
  ): Promise<void> {
    const notification = this.notifications.get(notificationId);
    if (!notification) throw new Error(`Missing notification ${notificationId}`);
    this.notifications.set(notificationId, {
      ...notification,
      status,
      lastError,
      updatedAt: new Date(),
    });
  }
}

function createLifecycle(
  billerCode = "TOPUPNET",
  payOutcome: BillerPaymentOutcome = {
    status: "CONFIRMED",
    billerReference: "biller-tx-1",
  },
) {
  const repository = new InMemoryPaymentRepository();
  const notificationRepository = new InMemoryNotificationRepository();
  const heldFunds = { amount: Money.zero() };
  const wallet = {
    findAccount: jest.fn().mockResolvedValue({
      id: "customer-1",
      tier: "BASIC",
      role: "CUSTOMER",
      walletId: "wallet-1",
    }),
    hold: jest.fn(async ({ amount }: { amount: string }) => {
      heldFunds.amount = heldFunds.amount.add(amount);
      return { walletId: "wallet-1", availableBalance: "79.00", heldBalance: heldFunds.amount.toFixedString(), journalId: "hold-1" };
    }),
    capture: jest.fn(async ({ totalAmount }: { totalAmount: string }) => {
      heldFunds.amount = heldFunds.amount.subtract(totalAmount);
      return { walletId: "wallet-1", availableBalance: "79.00", heldBalance: heldFunds.amount.toFixedString(), journalId: "capture-1" };
    }),
    release: jest.fn(async ({ amount }: { amount: string }) => {
      heldFunds.amount = heldFunds.amount.subtract(amount);
      return { walletId: "wallet-1", availableBalance: "100.00", heldBalance: heldFunds.amount.toFixedString(), journalId: "release-1" };
    }),
  } as unknown as WalletService;
  const catalog = {
    getServiceConfig: jest.fn().mockResolvedValue({
      billerId: "biller-1",
      billerCode,
      billerName: billerCode,
      protocol: "REST_JSON",
      isBillerActive: true,
      serviceId: "service-1",
      serviceCode: "SERVICE-1",
      serviceName: "Test Service",
      category: "MOBILE_TOPUP",
      minAmount: "1.00",
      maxAmount: "1000.00",
      inputFields: [],
      isServiceActive: true,
    }),
    validatePaymentInput: jest.fn().mockResolvedValue({ valid: true, serviceConfig: {} }),
  } as unknown as BillerCatalogService;
  const fees = {
    calculateFee: jest.fn().mockResolvedValue({
      billAmount: "20.00",
      feeAmount: "1.00",
      totalAmount: "21.00",
      strategyType: "FIXED",
      promotionApplied: false,
      roundingMode: "HALF_UP",
    }),
    calculateAgentCommission: jest.fn(),
  } as unknown as FeeCalculator;
  const fraud = {
    evaluate: jest.fn().mockResolvedValue({ allowed: true }),
    isAccountBlocked: jest.fn(),
  } as unknown as FraudChecker;
  const biller = {
    pay: jest.fn().mockResolvedValue(payOutcome),
    queryStatus: jest.fn().mockResolvedValue({
      status: "UNKNOWN",
      message: "Still waiting for biller confirmation",
    }),
    handleCallback: jest.fn().mockImplementation(async (_key: string, body: Record<string, unknown>) => ({
      duplicate: false,
      paymentReference: String(body.paymentReference ?? body.paymentId ?? ""),
      paymentOutcome: {
        status: "CONFIRMED" as const,
        billerReference: String(body.billerTransactionRef ?? "topupnet-tx-1"),
      },
    })),
  } as unknown as jest.Mocked<BillerAdapterPort>;
  const delivery = { deliver: jest.fn().mockResolvedValue(undefined) } as jest.Mocked<NotificationDeliveryPort>;
  const notifications = new NotificationServiceImpl(notificationRepository, delivery);
  const events = {
    publish: jest.fn(async (event: PayLinkDomainEvent) => notificationRepository.enqueue(event)),
    publishAll: jest.fn(async (items: readonly PayLinkDomainEvent[]) => items.forEach((event) => notificationRepository.enqueue(event))),
  };
  const payments = new PaymentServiceImpl(
    repository,
    wallet,
    catalog,
    fees,
    fraud,
    biller,
    events,
  );
  return {
    payments,
    repository,
    wallet,
    biller,
    events,
    heldFunds,
    notificationRepository,
    notifications,
    delivery,
  };
}

describe("Payment Processing + Notifications lifecycle integration", () => {
  const previousChannels = process.env.NOTIFICATION_CHANNELS;
  const previousRetryDelay = process.env.NOTIFICATION_RETRY_DELAY_MS;

  beforeEach(() => {
    process.env.NOTIFICATION_CHANNELS = "SMS";
    process.env.NOTIFICATION_RETRY_DELAY_MS = "0";
  });

  afterEach(() => {
    jest.useRealTimers();
    if (previousChannels === undefined) delete process.env.NOTIFICATION_CHANNELS;
    else process.env.NOTIFICATION_CHANNELS = previousChannels;
    if (previousRetryDelay === undefined) delete process.env.NOTIFICATION_RETRY_DELAY_MS;
    else process.env.NOTIFICATION_RETRY_DELAY_MS = previousRetryDelay;
  });

  it("Hard Case #1: a duplicate payment request creates one payment and captures once", async () => {
    const lifecycle = createLifecycle();

    const first = await lifecycle.payments.pay(PAYMENT_COMMAND);
    const duplicate = await lifecycle.payments.pay(PAYMENT_COMMAND);

    expect(duplicate).toEqual(first);
    expect(lifecycle.repository.createPaymentCount).toBe(1);
    expect(lifecycle.wallet.hold).toHaveBeenCalledTimes(1);
    expect(lifecycle.biller.pay).toHaveBeenCalledTimes(1);
    expect(lifecycle.wallet.capture).toHaveBeenCalledTimes(1);
    expect(lifecycle.repository.histories.get(first.id)?.map((entry) => entry.toState)).toEqual([
      PaymentState.INITIATED,
      PaymentState.FUNDS_HELD,
      PaymentState.SENT_TO_BILLER,
      PaymentState.COMPLETED,
    ]);
  });

  it("Hard Case #2: a simulated 12-second ElectroCo response timeout leaves funds held in Unknown", async () => {
    jest.useFakeTimers();
    let gatewayStarted!: () => void;
    const started = new Promise<void>((resolve) => { gatewayStarted = resolve; });
    const lifecycle = createLifecycle("ELECTROCO");
    lifecycle.biller.pay.mockImplementation(() => {
      gatewayStarted();
      return new Promise((resolve) => {
        setTimeout(() => resolve({
          status: "UNKNOWN",
          message: "ElectroCo timed out after 12 seconds",
        }), 12_000);
      });
    });

    const paymentPromise = lifecycle.payments.pay(PAYMENT_COMMAND);
    await started;
    await jest.advanceTimersByTimeAsync(12_000);
    const payment = await paymentPromise;

    expect(payment.state).toBe(PaymentState.UNKNOWN);
    expect(lifecycle.heldFunds.amount.toFixedString()).toBe("21.00");
    expect(lifecycle.wallet.capture).not.toHaveBeenCalled();
    expect(lifecycle.wallet.release).not.toHaveBeenCalled();
    expect(lifecycle.repository.histories.get(payment.id)?.map((entry) => entry.toState)).toEqual([
      PaymentState.INITIATED,
      PaymentState.FUNDS_HELD,
      PaymentState.SENT_TO_BILLER,
      PaymentState.UNKNOWN,
    ]);
  });

  it("Hard Case #3: AquaCo refusal releases the hold and sends a failure SMS with its reason", async () => {
    const lifecycle = createLifecycle("AQUACO", {
      status: "REFUSED",
      reasonCode: "BILLER_DECLINED",
      message: "AquaCo rejected the account reference",
    });

    const payment = await lifecycle.payments.pay(PAYMENT_COMMAND);
    await lifecycle.notifications.poll();

    expect(payment.state).toBe(PaymentState.REFUNDED);
    expect(lifecycle.wallet.release).toHaveBeenCalledTimes(1);
    expect(lifecycle.heldFunds.amount.toFixedString()).toBe("0.00");
    expect(lifecycle.repository.histories.get(payment.id)?.map((entry) => entry.toState)).toEqual([
      PaymentState.INITIATED,
      PaymentState.FUNDS_HELD,
      PaymentState.SENT_TO_BILLER,
      PaymentState.FAILED,
      PaymentState.REFUNDED,
    ]);
    const notification = [...lifecycle.notificationRepository.notifications.values()][0];
    expect(notification).toMatchObject({
      template: "PAYMENT_FAILED_REFUNDED",
      status: "SENT",
      variables: { failureReason: "AquaCo rejected the account reference" },
    });
    expect(lifecycle.delivery.deliver).toHaveBeenCalledTimes(1);
  });

  it("Hard Case #5: SMS provider failures retry three times without changing completed payment state", async () => {
    const lifecycle = createLifecycle();
    lifecycle.delivery.deliver.mockRejectedValue(new Error("SMS provider unavailable"));

    const payment = await lifecycle.payments.pay(PAYMENT_COMMAND);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await lifecycle.notifications.poll();
    }

    expect(payment.state).toBe(PaymentState.COMPLETED);
    expect(lifecycle.repository.payments.get(payment.id)?.state).toBe(PaymentState.COMPLETED);
    expect(lifecycle.wallet.capture).toHaveBeenCalledTimes(1);
    expect(lifecycle.wallet.release).not.toHaveBeenCalled();
    expect(lifecycle.delivery.deliver).toHaveBeenCalledTimes(3);
    expect([...lifecycle.notificationRepository.notifications.values()][0]).toMatchObject({
      status: "UNDELIVERED",
      attempts: 3,
      lastError: "SMS provider unavailable",
    });
  });

  it("Hard Case #6: duplicate TopUpNet success callbacks capture and complete once", async () => {
    const lifecycle = createLifecycle("TOPUPNET", {
      status: "UNKNOWN",
      message: "Awaiting TopUpNet callback",
    });
    const pending = await lifecycle.payments.pay(PAYMENT_COMMAND);
    const callback = {
      callbackId: "topupnet-callback-1",
      billerCode: "TOPUPNET",
      paymentId: pending.id,
      paymentReference: pending.id,
      billerTransactionRef: "topupnet-tx-1",
      status: "SUCCESS" as const,
      receivedAt: "2026-12-13T12:00:00.000Z",
    };

    const first = await lifecycle.payments.handleBillerCallback(
      callback.billerCode,
      "cb-1",
      callback,
    );
    const duplicate = await lifecycle.payments.handleBillerCallback(
      callback.billerCode,
      "cb-1",
      callback,
    );

    expect(first.duplicate).toBe(false);
    expect(first.payment?.state).toBe(PaymentState.COMPLETED);
    expect(duplicate).toEqual({ duplicate: true });
    expect(lifecycle.wallet.capture).toHaveBeenCalledTimes(1);
    expect(lifecycle.wallet.release).not.toHaveBeenCalled();
    expect(lifecycle.repository.histories.get(pending.id)?.filter(
      (entry) => entry.toState === PaymentState.COMPLETED,
    )).toHaveLength(1);
    expect(lifecycle.events.publish.mock.calls.filter(
      ([event]) => event.eventType === PAYMENT_EVENT_TYPES.COMPLETED,
    )).toHaveLength(1);
  });

  it("queries Unknown payments at scheduled retries without resubmitting or releasing their hold", async () => {
    const lifecycle = createLifecycle("ELECTROCO", {
      status: "UNKNOWN",
      message: "Initial biller timeout",
    });
    const payment = await lifecycle.payments.pay(PAYMENT_COMMAND);
    expect(lifecycle.repository.retrySchedule.map(({ scheduledAt }) =>
      scheduledAt.getTime() - lifecycle.repository.retryScheduleStart!.getTime(),
    )).toEqual([60_000, 5 * 60_000, 15 * 60_000]);

    for (let attemptNo = 1; attemptNo <= 3; attemptNo += 1) {
      lifecycle.repository.dueRetries = [{ id: `retry-${attemptNo}`, paymentId: payment.id, attemptNo }];
      await lifecycle.payments.processDueRetries(new Date(), 1);
    }

    expect(lifecycle.biller.pay).toHaveBeenCalledTimes(1);
    expect(lifecycle.biller.queryStatus).toHaveBeenCalledTimes(3);
    expect(lifecycle.repository.completedRetries).toEqual([
      { id: "retry-1", outcome: "FAILED" },
      { id: "retry-2", outcome: "FAILED" },
      { id: "retry-3", outcome: "EXHAUSTED" },
    ]);
    expect(lifecycle.repository.payments.get(payment.id)?.state).toBe(PaymentState.UNKNOWN);
    expect(lifecycle.heldFunds.amount.toFixedString()).toBe("21.00");
    expect(lifecycle.wallet.release).not.toHaveBeenCalled();
  });
});
