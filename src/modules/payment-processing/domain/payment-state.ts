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

export class PaymentStateMachine {
  private static readonly TRANSITIONS: Readonly<
    Partial<Record<PaymentState, readonly PaymentState[]>>
  > = {
    [PaymentState.INITIATED]: [PaymentState.FUNDS_HELD, PaymentState.REJECTED],
    [PaymentState.FUNDS_HELD]: [PaymentState.SENT_TO_BILLER],
    [PaymentState.SENT_TO_BILLER]: [
      PaymentState.COMPLETED,
      PaymentState.FAILED,
      PaymentState.UNKNOWN,
    ],
    [PaymentState.UNKNOWN]: [PaymentState.COMPLETED, PaymentState.FAILED],
    [PaymentState.FAILED]: [PaymentState.REFUNDED],
  };

  static canTransition(from: PaymentState, to: PaymentState): boolean {
    return this.TRANSITIONS[from]?.includes(to) ?? false;
  }

  static requireTransition(from: PaymentState, to: PaymentState): void {
    if (!this.canTransition(from, to)) {
      throw new ValidationError(
        `Invalid payment state transition: ${from} -> ${to}`,
        "INVALID_PAYMENT_TRANSITION",
        { from, to },
      );
    }
  }
}
