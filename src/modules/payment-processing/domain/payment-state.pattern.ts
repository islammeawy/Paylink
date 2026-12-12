import {
  InvalidPaymentStateTransitionError,
  PaymentState,
} from "./payment-state.enum";

/**
 * GoF State pattern contract for each canonical PaymentState (Brief Section 2.5).
 */
export interface PaymentStateHandler {
  readonly state: PaymentState;
  readonly isTerminal: boolean;
  allowedNextStates(): readonly PaymentState[];
  canTransitionTo(target: PaymentState): boolean;
  transitionTo(target: PaymentState): PaymentState;
}

abstract class BasePaymentState implements PaymentStateHandler {
  abstract readonly state: PaymentState;
  abstract readonly isTerminal: boolean;

  abstract allowedNextStates(): readonly PaymentState[];

  canTransitionTo(target: PaymentState): boolean {
    return this.allowedNextStates().includes(target);
  }

  transitionTo(target: PaymentState): PaymentState {
    if (!this.canTransitionTo(target)) {
      throw new InvalidPaymentStateTransitionError(this.state, target);
    }
    return target;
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
}

export class FundsHeldState extends BasePaymentState {
  readonly state = PaymentState.FUNDS_HELD;
  readonly isTerminal = false;
  private static readonly ALLOWED = [PaymentState.SENT_TO_BILLER] as const;

  allowedNextStates(): readonly PaymentState[] {
    return FundsHeldState.ALLOWED;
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
}

export class FailedState extends BasePaymentState {
  readonly state = PaymentState.FAILED;
  readonly isTerminal = false;
  private static readonly ALLOWED = [PaymentState.REFUNDED] as const;

  allowedNextStates(): readonly PaymentState[] {
    return FailedState.ALLOWED;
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
