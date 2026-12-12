import { ConflictError } from "../../../shared/errors/domain-error";

/**
 * The 8 canonical payment states mandated by PayLink Brief Section 2.5.
 */
export enum PaymentState {
  INITIATED = "Initiated",
  FUNDS_HELD = "FundsHeld",
  REJECTED = "Rejected",
  SENT_TO_BILLER = "SentToBiller",
  COMPLETED = "Completed",
  FAILED = "Failed",
  UNKNOWN = "Unknown",
  REFUNDED = "Refunded",
}

export type PaymentLifecycleAction =
  | "HOLD_FUNDS"
  | "REJECT"
  | "SEND_TO_BILLER"
  | "CONFIRM_SUCCESS"
  | "MARK_FAILED"
  | "MARK_UNKNOWN"
  | "RELEASE_HOLD";

export interface PaymentTransitionMetadata {
  cause: string;
  actor: string;
  occurredAt?: Date;
  historyEntryId?: string;
  billerReference?: string;
  failureReason?: string;
}

/**
 * Domain error thrown when a payment attempts a transition prohibited
 * by the Section 2.5 state machine.
 */
export class InvalidPaymentStateTransitionError extends ConflictError {
  constructor(
    fromState: PaymentState,
    attemptedAction: PaymentLifecycleAction | PaymentState,
    allowedTargets: readonly PaymentState[],
  ) {
    super(
      `Invalid payment state transition from "${fromState}" via "${attemptedAction}". Allowed next states: [${allowedTargets.join(", ") || "NONE (terminal state)"}]`,
      "INVALID_PAYMENT_STATE_TRANSITION",
      {
        fromState,
        attemptedAction,
        allowedTargets: [...allowedTargets],
      },
    );
  }
}
