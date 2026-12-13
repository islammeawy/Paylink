import { ValidationError } from "../../../src/shared/errors";
import {
  InvalidPaymentStateTransitionError,
  Payment,
  PaymentState,
  PaymentStateMachine,
  PaymentStateRegistry,
} from "../../../src/modules/payment-processing/domain";
import { IdempotencyRecord } from "../../../src/modules/payment-processing/domain";

function createInitiatedPayment() {
  return new Payment({
    id: "payment-1",
    customerId: "customer-1",
    inquiryId: "inquiry-1",
    idempotencyKey: "idem-1",
    billerCode: "ELECTROCO",
    serviceId: "service-1",
    billAmount: "350.00",
    feeAmount: "2.50",
    totalAmount: "352.50",
    state: PaymentState.INITIATED,
  });
}

describe("Payment state machine", () => {
  it("defines exactly the eight canonical states", () => {
    expect(Object.values(PaymentState).sort()).toEqual([
      "COMPLETED",
      "FAILED",
      "FUNDS_HELD",
      "INITIATED",
      "REFUNDED",
      "REJECTED",
      "SENT_TO_BILLER",
      "UNKNOWN",
    ]);
  });

  it("allows only the required transitions", () => {
    expect(
      PaymentStateMachine.canTransition(
        PaymentState.INITIATED,
        PaymentState.FUNDS_HELD,
      ),
    ).toBe(true);
    expect(
      PaymentStateMachine.canTransition(
        PaymentState.SENT_TO_BILLER,
        PaymentState.UNKNOWN,
      ),
    ).toBe(true);
    expect(
      PaymentStateMachine.canTransition(
        PaymentState.UNKNOWN,
        PaymentState.REFUNDED,
      ),
    ).toBe(false);
    expect(() =>
      PaymentStateMachine.requireTransition(
        PaymentState.UNKNOWN,
        PaymentState.REFUNDED,
      ),
    ).toThrow(InvalidPaymentStateTransitionError);
  });

  it("records transitions and rejects invalid transitions", () => {
    const payment = createInitiatedPayment();

    payment.transition(PaymentState.FUNDS_HELD, "Funds reserved", "customer-1");
    payment.transition(
      PaymentState.SENT_TO_BILLER,
      "Adapter call started",
      "SYSTEM",
    );

    expect(payment.state).toBe(PaymentState.SENT_TO_BILLER);
    expect(payment.history).toHaveLength(2);
    expect(() =>
      payment.transition(
        PaymentState.REFUNDED,
        "Unsafe timeout refund",
        "SYSTEM",
      ),
    ).toThrow(ValidationError);
    expect(payment.state).toBe(PaymentState.SENT_TO_BILLER);
    expect(payment.history).toHaveLength(2);
  });

  it("supports all valid Section 2.5 terminal and recovery paths via the State pattern", () => {
    const completed = createInitiatedPayment();
    completed.transition(PaymentState.FUNDS_HELD, "Hold", "SYSTEM");
    completed.transition(PaymentState.SENT_TO_BILLER, "Dispatch", "SYSTEM");
    completed.transition(PaymentState.COMPLETED, "Confirmed", "ELECTROCO");
    expect(completed.isTerminal).toBe(true);
    expect(completed.allowedNextStates()).toEqual([]);

    const rejected = createInitiatedPayment();
    rejected.transition(PaymentState.REJECTED, "Velocity exceeded", "FRAUD");
    expect(rejected.isTerminal).toBe(true);
    expect(rejected.allowedNextStates()).toEqual([]);

    const unknownRecovered = createInitiatedPayment();
    unknownRecovered.transition(PaymentState.FUNDS_HELD, "Hold", "SYSTEM");
    unknownRecovered.transition(PaymentState.SENT_TO_BILLER, "Send", "SYSTEM");
    unknownRecovered.transition(PaymentState.UNKNOWN, "10s timeout", "SYSTEM");
    expect(unknownRecovered.canTransitionTo(PaymentState.COMPLETED)).toBe(true);
    expect(unknownRecovered.canTransitionTo(PaymentState.FAILED)).toBe(true);
    expect(unknownRecovered.canTransitionTo(PaymentState.REFUNDED)).toBe(false);
    unknownRecovered.transition(PaymentState.FAILED, "Recon missed", "RECON");
    unknownRecovered.transition(PaymentState.REFUNDED, "Hold released", "SYSTEM");
    expect(unknownRecovered.isTerminal).toBe(true);
    expect(unknownRecovered.history).toHaveLength(5);
  });

  it("rejects every disallowed transition across all 8 concrete state handlers", () => {
    const allowedMap: Record<PaymentState, readonly PaymentState[]> = {
      [PaymentState.INITIATED]: [PaymentState.FUNDS_HELD, PaymentState.REJECTED],
      [PaymentState.FUNDS_HELD]: [PaymentState.SENT_TO_BILLER],
      [PaymentState.SENT_TO_BILLER]: [
        PaymentState.COMPLETED,
        PaymentState.FAILED,
        PaymentState.UNKNOWN,
      ],
      [PaymentState.UNKNOWN]: [PaymentState.COMPLETED, PaymentState.FAILED],
      [PaymentState.FAILED]: [PaymentState.REFUNDED],
      [PaymentState.COMPLETED]: [],
      [PaymentState.REJECTED]: [],
      [PaymentState.REFUNDED]: [],
    };

    for (const fromState of Object.values(PaymentState)) {
      const handler = PaymentStateRegistry.getHandler(fromState);
      expect(handler.state).toBe(fromState);
      expect(handler.allowedNextStates()).toEqual(allowedMap[fromState]);

      for (const toState of Object.values(PaymentState)) {
        if (allowedMap[fromState].includes(toState)) {
          expect(handler.transitionTo(toState)).toBe(toState);
        } else {
          expect(() => handler.transitionTo(toState)).toThrow(
            InvalidPaymentStateTransitionError,
          );
        }
      }
    }
  });

  it("validates totals and transition metadata", () => {
    expect(
      () =>
        new Payment({
          id: "p-bad",
          customerId: "c1",
          idempotencyKey: "k1",
          billerCode: "ELECTROCO",
          serviceId: "s1",
          billAmount: "10.00",
          feeAmount: "2.50",
          totalAmount: "99.00",
          state: PaymentState.INITIATED,
        }),
    ).toThrow(ValidationError);

    const payment = createInitiatedPayment();
    expect(() =>
      payment.transition(PaymentState.FUNDS_HELD, " ", "SYSTEM"),
    ).toThrow(ValidationError);
    expect(() =>
      payment.transition(PaymentState.FUNDS_HELD, "Valid cause", " "),
    ).toThrow(ValidationError);
    expect(payment.state).toBe(PaymentState.INITIATED);
  });

  it("replays identical idempotency responses and rejects conflicting payloads", () => {
    const record = new IdempotencyRecord({
      customerId: "customer-1",
      idempotencyKey: "idem-1",
      requestHash: "hash-a",
      status: "COMPLETED",
      responsePayload: { paymentId: "payment-1", state: "COMPLETED" },
      expiresAt: new Date(Date.now() + 60_000),
    });

    expect(record.replayOrConflict("hash-a")).toEqual({
      paymentId: "payment-1",
      state: "COMPLETED",
    });
    expect(() => record.replayOrConflict("hash-b")).toThrow(
      "Idempotency key was already used with a different request",
    );
  });
});
