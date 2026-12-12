import { ValidationError } from "../../../src/shared/errors";
import {
  Payment,
  PaymentState,
  PaymentStateMachine,
} from "../../../src/modules/payment-processing/domain";
import { IdempotencyRecord } from "../../../src/modules/payment-processing/domain";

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
  });

  it("records transitions and rejects invalid transitions", () => {
    const payment = new Payment({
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

    payment.transition(PaymentState.FUNDS_HELD, "Funds reserved", "customer-1");
    payment.transition(PaymentState.SENT_TO_BILLER, "Adapter call started", "SYSTEM");

    expect(payment.state).toBe(PaymentState.SENT_TO_BILLER);
    expect(payment.history).toHaveLength(2);
    expect(() =>
      payment.transition(PaymentState.REFUNDED, "Unsafe timeout refund", "SYSTEM"),
    ).toThrow(ValidationError);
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
