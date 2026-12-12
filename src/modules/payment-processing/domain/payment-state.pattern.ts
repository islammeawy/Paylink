import {
  InvalidPaymentStateTransitionError,
  type PaymentLifecycleAction,
  PaymentState,
} from "./payment-state.types";

/**
 * GoF State pattern contract for a single Payment lifecycle state.
 * Each concrete state permits only the transitions defined in Section 2.5
 * and rejects all others with InvalidPaymentStateTransitionError.
 */
export interface PaymentStateHandler {
  readonly state: PaymentState;
  readonly isTerminal: boolean;
  allowedNextStates(): readonly PaymentState[];
  canTransitionTo(target: PaymentState): boolean;
  holdFunds(): PaymentState;
  reject(): PaymentState;
  sendToBiller(): PaymentState;
  confirmSuccess(): PaymentState;
  markFailed(): PaymentState;
  markUnknown(): PaymentState;
  releaseHold(): PaymentState;
}

abstract class BasePaymentState implements PaymentStateHandler {
  abstract readonly state: PaymentState;
  abstract readonly isTerminal: boolean;

  abstract allowedNextStates(): readonly PaymentState[];

  canTransitionTo(target: PaymentState): boolean {
    return this.allowedNextStates().includes(target);
  }

  holdFunds(): PaymentState {
    return this.rejectAction("HOLD_FUNDS");
  }

  reject(): PaymentState {
    return this.rejectAction("REJECT");
  }

  sendToBiller(): PaymentState {
    return this.rejectAction("SEND_TO_BILLER");
  }

  confirmSuccess(): PaymentState {
    return this.rejectAction("CONFIRM_SUCCESS");
  }

  markFailed(): PaymentState {
    return this.rejectAction("MARK_FAILED");
  }

  markUnknown(): PaymentState {
    return this.rejectAction("MARK_UNKNOWN");
  }

  releaseHold(): PaymentState {
    return this.rejectAction("RELEASE_HOLD");
  }

  protected rejectAction(action: PaymentLifecycleAction): never {
    throw new InvalidPaymentStateTransitionError(
      this.state,
      action,
      this.allowedNextStates(),
    );
  }
}

export class InitiatedState extends BasePaymentState {
  readonly state = PaymentState.INITIATED;
  readonly isTerminal = false;
  private static readonly ALLOWED = [
    PaymentState.FUNDS_HELD,
    PaymentState.REJECTED,
  ] as const;

  allowedNextStates(): readonly PaymentState[] {
    return InitiatedState.ALLOWED;
  }

  override holdFunds(): PaymentState {
    return PaymentState.FUNDS_HELD;
  }

  override reject(): PaymentState {
    return PaymentState.REJECTED;
  }
}

export class FundsHeldState extends BasePaymentState {
  readonly state = PaymentState.FUNDS_HELD;
  readonly isTerminal = false;
  private static readonly ALLOWED = [PaymentState.SENT_TO_BILLER] as const;

  allowedNextStates(): readonly PaymentState[] {
    return FundsHeldState.ALLOWED;
  }

  override sendToBiller(): PaymentState {
    return PaymentState.SENT_TO_BILLER;
  }
}

export class SentToBillerState extends BasePaymentState {
  readonly state = PaymentState.SENT_TO_BILLER;
  readonly isTerminal = false;
  private static readonly ALLOWED = [
    PaymentState.COMPLETED,
    PaymentState.FAILED,
    PaymentState.UNKNOWN,
  ] as const;

  allowedNextStates(): readonly PaymentState[] {
    return SentToBillerState.ALLOWED;
  }

  override confirmSuccess(): PaymentState {
    return PaymentState.COMPLETED;
  }

  override markFailed(): PaymentState {
    return PaymentState.FAILED;
  }

  override markUnknown(): PaymentState {
    return PaymentState.UNKNOWN;
  }
}

export class UnknownState extends BasePaymentState {
  readonly state = PaymentState.UNKNOWN;
  readonly isTerminal = false;
  private static readonly ALLOWED = [
    PaymentState.COMPLETED,
    PaymentState.FAILED,
  ] as const;

  allowedNextStates(): readonly PaymentState[] {
    return UnknownState.ALLOWED;
  }

  override confirmSuccess(): PaymentState {
    return PaymentState.COMPLETED;
  }

  override markFailed(): PaymentState {
    return PaymentState.FAILED;
  }
}

export class FailedState extends BasePaymentState {
  readonly state = PaymentState.FAILED;
  readonly isTerminal = false;
  private static readonly ALLOWED = [PaymentState.REFUNDED] as const;

  allowedNextStates(): readonly PaymentState[] {
    return FailedState.ALLOWED;
  }

  override releaseHold(): PaymentState {
    return PaymentState.REFUNDED;
  }
}

export class CompletedState extends BasePaymentState {
  readonly state = PaymentState.COMPLETED;
  readonly isTerminal = true;

  allowedNextStates(): readonly PaymentState[] {
    return [];
  }
}

export class RejectedState extends BasePaymentState {
  readonly state = PaymentState.REJECTED;
  readonly isTerminal = true;

  allowedNextStates(): readonly PaymentState[] {
    return [];
  }
}

export class RefundedState extends BasePaymentState {
  readonly state = PaymentState.REFUNDED;
  readonly isTerminal = true;

  allowedNextStates(): readonly PaymentState[] {
    return [];
  }
}

export class PaymentStateRegistry {
  private static readonly HANDLERS: Record<PaymentState, PaymentStateHandler> = {
    [PaymentState.INITIATED]: new InitiatedState(),
    [PaymentState.FUNDS_HELD]: new FundsHeldState(),
    [PaymentState.REJECTED]: new RejectedState(),
    [PaymentState.SENT_TO_BILLER]: new SentToBillerState(),
    [PaymentState.COMPLETED]: new CompletedState(),
    [PaymentState.FAILED]: new FailedState(),
    [PaymentState.UNKNOWN]: new UnknownState(),
    [PaymentState.REFUNDED]: new RefundedState(),
  };

  static getHandler(state: PaymentState): PaymentStateHandler {
    return PaymentStateRegistry.HANDLERS[state];
  }
}
