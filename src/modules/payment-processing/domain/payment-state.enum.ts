import { ValidationError } from "../../../shared/errors";

export enum PaymentState {
  INITIATED = "INITIATED",
  FUNDS_HELD = "FUNDS_HELD",
  REJECTED = "REJECTED",
  SENT_TO_BILLER = "SENT_TO_BILLER",
  COMPLETED = "COMPLETED",
  FAILED = "FAILED",
  UNKNOWN = "UNKNOWN",
  REFUNDED = "REFUNDED",
}

export class InvalidPaymentStateTransitionError extends ValidationError {
  constructor(from: PaymentState, to: PaymentState) {
    super(
      `Invalid payment state transition: ${from} -> ${to}`,
      "INVALID_PAYMENT_TRANSITION",
      { from, to },
    );
  }
}
