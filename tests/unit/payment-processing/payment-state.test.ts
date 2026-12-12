import {
  InvalidPaymentStateTransitionError,
  Payment,
  PaymentState,
  PaymentStateHistoryEntry,
  PaymentStateRegistry,
} from "../../../src/modules/payment-processing/domain";
import { ValidationError } from "../../../src/shared/errors";

function createBasePayment() {
  return Payment.create({
    id: "pay-1",
    idempotencyKey: "idem-1",
    customerId: "cust-1",
    agentId: null,
    billerId: "biller-electroco",
    billerCode: "electroco",
    serviceId: "svc-elec",
    serviceCode: "elec_bill",
    inquiryId: "inq-1",
    billReference: "123456",
    billAmount: "350.00",
    feeAmount: "2.50",
    totalAmount: "352.50",
    createdAt: new Date("2026-12-13T00:00:00.000Z"),
    initialHistoryEntryId: "hist-0",
  });
}

describe("Payment State Pattern & State History", () => {
  it("initializes in Initiated state with an initial state history entry", () => {
    const payment = createBasePayment();

    expect(payment.state).toBe(PaymentState.INITIATED);
    expect(payment.isTerminal).toBe(false);
    expect(payment.allowedNextStates()).toEqual([
      PaymentState.FUNDS_HELD,
      PaymentState.REJECTED,
    ]);
    expect(payment.canTransitionTo(PaymentState.FUNDS_HELD)).toBe(true);
    expect(payment.canTransitionTo(PaymentState.COMPLETED)).toBe(false);

    expect(payment.stateHistory).toHaveLength(1);
    expect(payment.stateHistory[0]).toMatchObject({
      id: "hist-0",
      paymentId: "pay-1",
      fromState: null,
      toState: PaymentState.INITIATED,
      cause: "Payment request initiated",
      actor: "cust-1",
    });
  });

  it("executes the synchronous happy path Initiated -> FundsHeld -> SentToBiller -> Completed", () => {
    const payment = createBasePayment();
    const t1 = new Date("2026-12-13T00:00:01.000Z");
    const t2 = new Date("2026-12-13T00:00:02.000Z");
    const t3 = new Date("2026-12-13T00:00:03.000Z");

    payment.holdFunds({
      historyEntryId: "hist-1",
      cause: "Fraud checks passed and funds reserved",
      actor: "SYSTEM",
      occurredAt: t1,
    });
    expect(payment.state).toBe(PaymentState.FUNDS_HELD);

    payment.sendToBiller({
      historyEntryId: "hist-2",
      cause: "Dispatched to ElectroCo adapter",
      actor: "SYSTEM",
      occurredAt: t2,
    });
    expect(payment.state).toBe(PaymentState.SENT_TO_BILLER);

    payment.confirmSuccess({
      historyEntryId: "hist-3",
      cause: "Biller confirmed payment",
      actor: "ELECTROCO",
      billerReference: "ELEC-7788",
      occurredAt: t3,
    });

    expect(payment.state).toBe(PaymentState.COMPLETED);
    expect(payment.isTerminal).toBe(true);
    expect(payment.billerReference).toBe("ELEC-7788");
    expect(payment.allowedNextStates()).toEqual([]);

    expect(payment.stateHistory).toHaveLength(4);
    expect(
      payment.stateHistory.map((h) => [h.fromState, h.toState, h.actor]),
    ).toEqual([
      [null, PaymentState.INITIATED, "cust-1"],
      [PaymentState.INITIATED, PaymentState.FUNDS_HELD, "SYSTEM"],
      [PaymentState.FUNDS_HELD, PaymentState.SENT_TO_BILLER, "SYSTEM"],
      [PaymentState.SENT_TO_BILLER, PaymentState.COMPLETED, "ELECTROCO"],
    ]);
  });

  it("supports Initiated -> Rejected and seals terminal state", () => {
    const payment = createBasePayment();

    payment.reject({
      cause: "Velocity check exceeded",
      actor: "FRAUD_ENGINE",
      failureReason: "VELOCITY_LIMIT_EXCEEDED",
    });

    expect(payment.state).toBe(PaymentState.REJECTED);
    expect(payment.isTerminal).toBe(true);
    expect(payment.failureReason).toBe("VELOCITY_LIMIT_EXCEEDED");
    expect(payment.stateHistory).toHaveLength(2);

    expect(() =>
      payment.holdFunds({ cause: "Retry", actor: "SYSTEM" }),
    ).toThrow(InvalidPaymentStateTransitionError);
    expect(payment.stateHistory).toHaveLength(2);
  });

  it("supports SentToBiller -> Failed -> Refunded and records full history", () => {
    const payment = createBasePayment();
    payment.holdFunds({ cause: "Hold", actor: "SYSTEM" });
    payment.sendToBiller({ cause: "Sent to AquaCo", actor: "SYSTEM" });

    payment.markFailed({
      cause: "AquaCo refused: ERR_AMOUNT_EXCEEDS_BILL",
      actor: "AQUACO",
    });
    expect(payment.state).toBe(PaymentState.FAILED);
    expect(payment.isTerminal).toBe(false);
    expect(payment.failureReason).toBe(
      "AquaCo refused: ERR_AMOUNT_EXCEEDS_BILL",
    );

    payment.releaseHold({
      cause: "Hold released to wallet",
      actor: "SYSTEM",
    });
    expect(payment.state).toBe(PaymentState.REFUNDED);
    expect(payment.isTerminal).toBe(true);
    expect(payment.stateHistory).toHaveLength(5);
  });

  it("supports Unknown -> Completed and Unknown -> Failed -> Refunded while forbidding Unknown -> Refunded directly", () => {
    const unknownToCompleted = createBasePayment();
    unknownToCompleted.holdFunds({ cause: "Hold", actor: "SYSTEM" });
    unknownToCompleted.sendToBiller({ cause: "Dispatch", actor: "SYSTEM" });
    unknownToCompleted.markUnknown({ cause: "10s timeout", actor: "SYSTEM" });

    expect(unknownToCompleted.state).toBe(PaymentState.UNKNOWN);
    expect(unknownToCompleted.allowedNextStates()).toEqual([
      PaymentState.COMPLETED,
      PaymentState.FAILED,
    ]);

    // Section 2.5 invariant: Unknown must never auto-refund directly
    expect(() =>
      unknownToCompleted.releaseHold({
        cause: "Illegal auto-refund",
        actor: "SYSTEM",
      }),
    ).toThrow(InvalidPaymentStateTransitionError);
    expect(unknownToCompleted.state).toBe(PaymentState.UNKNOWN);

    unknownToCompleted.confirmSuccess({
      cause: "TopUpNet callback success",
      actor: "TOPUPNET_CALLBACK",
      billerReference: "TOP-999",
    });
    expect(unknownToCompleted.state).toBe(PaymentState.COMPLETED);
    expect(unknownToCompleted.billerReference).toBe("TOP-999");

    const unknownToRefunded = createBasePayment();
    unknownToRefunded.holdFunds({ cause: "Hold", actor: "SYSTEM" });
    unknownToRefunded.sendToBiller({ cause: "Dispatch", actor: "SYSTEM" });
    unknownToRefunded.markUnknown({ cause: "10s timeout", actor: "SYSTEM" });
    unknownToRefunded.markFailed({
      cause: "Nightly reconciliation found no payment",
      actor: "RECONCILIATION",
    });
    unknownToRefunded.releaseHold({
      cause: "Hold released after reconciliation failure",
      actor: "SYSTEM",
    });
    expect(unknownToRefunded.state).toBe(PaymentState.REFUNDED);
    expect(unknownToRefunded.stateHistory).toHaveLength(6);
  });

  it("rejects every disallowed action across all 8 states without mutating state or history", () => {
    const allActions: Array<
      [
        string,
        (p: Payment) => PaymentStateHistoryEntry,
        PaymentState[],
      ]
    > = [
      [
        "holdFunds",
        (p) => p.holdFunds({ cause: "test", actor: "TEST" }),
        [PaymentState.INITIATED],
      ],
      [
        "reject",
        (p) => p.reject({ cause: "test", actor: "TEST" }),
        [PaymentState.INITIATED],
      ],
      [
        "sendToBiller",
        (p) => p.sendToBiller({ cause: "test", actor: "TEST" }),
        [PaymentState.FUNDS_HELD],
      ],
      [
        "confirmSuccess",
        (p) => p.confirmSuccess({ cause: "test", actor: "TEST" }),
        [PaymentState.SENT_TO_BILLER, PaymentState.UNKNOWN],
      ],
      [
        "markFailed",
        (p) => p.markFailed({ cause: "test", actor: "TEST" }),
        [PaymentState.SENT_TO_BILLER, PaymentState.UNKNOWN],
      ],
      [
        "markUnknown",
        (p) => p.markUnknown({ cause: "test", actor: "TEST" }),
        [PaymentState.SENT_TO_BILLER],
      ],
      [
        "releaseHold",
        (p) => p.releaseHold({ cause: "test", actor: "TEST" }),
        [PaymentState.FAILED],
      ],
    ];

    for (const state of Object.values(PaymentState)) {
      const handler = PaymentStateRegistry.getHandler(state);
      expect(handler.state).toBe(state);

      for (const [, invoke, validFromStates] of allActions) {
        if (validFromStates.includes(state)) {
          continue;
        }
        const payment = Payment.rehydrate({
          id: "pay-rehydrate",
          idempotencyKey: "idem-r",
          customerId: "cust-1",
          agentId: null,
          billerId: "b1",
          billerCode: "ELECTROCO",
          serviceId: "s1",
          serviceCode: "ELEC",
          inquiryId: null,
          billReference: "123",
          billAmount: "100.00",
          feeAmount: "2.50",
          totalAmount: "102.50",
          commissionAmount: null,
          state,
          billerReference: null,
          failureReason: null,
          createdAt: new Date("2026-12-13T00:00:00.000Z"),
          updatedAt: new Date("2026-12-13T00:00:00.000Z"),
          stateHistory: [],
        });

        expect(() => invoke(payment)).toThrow(InvalidPaymentStateTransitionError);
        expect(payment.state).toBe(state);
        expect(payment.stateHistory).toHaveLength(0);
      }
    }
  });

  it("validates Payment.create invariants and PaymentStateHistoryEntry fields", () => {
    expect(() =>
      Payment.create({
        id: " ",
        idempotencyKey: "idem",
        customerId: "cust",
        billerId: "b",
        billerCode: "ELECTROCO",
        serviceId: "s",
        serviceCode: "ELEC",
        billReference: "123",
        billAmount: "10.00",
        feeAmount: "2.50",
        totalAmount: "12.50",
      }),
    ).toThrow(ValidationError);

    expect(() =>
      Payment.create({
        id: "p1",
        idempotencyKey: "idem",
        customerId: "cust",
        billerId: "b",
        billerCode: "ELECTROCO",
        serviceId: "s",
        serviceCode: "ELEC",
        billReference: "123",
        billAmount: "0.00",
        feeAmount: "2.50",
        totalAmount: "2.50",
      }),
    ).toThrow(ValidationError);

    expect(() =>
      Payment.create({
        id: "p1",
        idempotencyKey: "idem",
        customerId: "cust",
        billerId: "b",
        billerCode: "ELECTROCO",
        serviceId: "s",
        serviceCode: "ELEC",
        billReference: "123",
        billAmount: "10.00",
        feeAmount: "-1.00",
        totalAmount: "9.00",
      }),
    ).toThrow(ValidationError);

    expect(() =>
      Payment.create({
        id: "p1",
        idempotencyKey: "idem",
        customerId: "cust",
        billerId: "b",
        billerCode: "ELECTROCO",
        serviceId: "s",
        serviceCode: "ELEC",
        billReference: "123",
        billAmount: "10.00",
        feeAmount: "2.50",
        totalAmount: "15.00",
      }),
    ).toThrow(ValidationError);

    expect(() =>
      Payment.create({
        id: "p1",
        idempotencyKey: "idem",
        customerId: "cust",
        billerId: "b",
        billerCode: "ELECTROCO",
        serviceId: "s",
        serviceCode: "ELEC",
        billReference: "123",
        billAmount: "10.00",
        feeAmount: "2.50",
        totalAmount: "12.50",
        commissionAmount: "-0.50",
      }),
    ).toThrow(ValidationError);

    expect(() =>
      PaymentStateHistoryEntry.create({
        id: "h1",
        paymentId: "p1",
        fromState: null,
        toState: PaymentState.INITIATED,
        cause: " ",
        actor: "SYSTEM",
        occurredAt: new Date(),
      }),
    ).toThrow(ValidationError);

    expect(() =>
      PaymentStateHistoryEntry.create({
        id: "h1",
        paymentId: "p1",
        fromState: null,
        toState: PaymentState.INITIATED,
        cause: "init",
        actor: "SYSTEM",
        occurredAt: new Date("invalid-date"),
      }),
    ).toThrow(ValidationError);

    const payment = createBasePayment();
    expect(() =>
      payment.holdFunds({ cause: "valid", actor: " " }),
    ).toThrow(ValidationError);
    expect(payment.state).toBe(PaymentState.INITIATED);
    expect(payment.stateHistory).toHaveLength(1);
    expect(payment.updatedAt.toISOString()).toBe("2026-12-13T00:00:00.000Z");
  });
});
