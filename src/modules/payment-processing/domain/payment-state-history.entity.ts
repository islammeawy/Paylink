import { ValidationError } from "../../../shared/errors/domain-error";
import { PaymentState } from "./payment-state.types";

export interface PaymentStateHistoryEntryProps {
  id: string;
  paymentId: string;
  fromState: PaymentState | null;
  toState: PaymentState;
  cause: string;
  actor: string;
  occurredAt: Date;
}

/**
 * Immutable audit record for a single payment lifecycle state transition.
 */
export class PaymentStateHistoryEntry {
  public readonly id: string;
  public readonly paymentId: string;
  public readonly fromState: PaymentState | null;
  public readonly toState: PaymentState;
  public readonly cause: string;
  public readonly actor: string;
  public readonly occurredAt: Date;

  private constructor(props: PaymentStateHistoryEntryProps) {
    this.id = props.id;
    this.paymentId = props.paymentId;
    this.fromState = props.fromState;
    this.toState = props.toState;
    this.cause = props.cause;
    this.actor = props.actor;
    this.occurredAt = new Date(props.occurredAt.getTime());
  }

  static create(props: PaymentStateHistoryEntryProps): PaymentStateHistoryEntry {
    const id = props.id.trim();
    const paymentId = props.paymentId.trim();
    const cause = props.cause.trim();
    const actor = props.actor.trim();

    if (!id) {
      throw new ValidationError(
        "State history entry id is required",
        "INVALID_STATE_HISTORY_ENTRY",
      );
    }
    if (!paymentId) {
      throw new ValidationError(
        "State history paymentId is required",
        "INVALID_STATE_HISTORY_ENTRY",
      );
    }
    if (!cause) {
      throw new ValidationError(
        "State transition cause is required",
        "INVALID_STATE_HISTORY_ENTRY",
      );
    }
    if (!actor) {
      throw new ValidationError(
        "State transition actor is required",
        "INVALID_STATE_HISTORY_ENTRY",
      );
    }
    if (Number.isNaN(props.occurredAt.getTime())) {
      throw new ValidationError(
        "State transition occurredAt must be a valid Date",
        "INVALID_STATE_HISTORY_ENTRY",
      );
    }

    return new PaymentStateHistoryEntry({
      ...props,
      id,
      paymentId,
      cause,
      actor,
    });
  }
}
