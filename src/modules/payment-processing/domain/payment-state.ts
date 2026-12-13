import {
  InvalidPaymentStateTransitionError,
  PaymentState,
} from "./payment-state.enum";
import {
  type PaymentStateHandler,
  PaymentStateRegistry,
} from "./payment-state.pattern";

export { InvalidPaymentStateTransitionError, PaymentState };

export class PaymentStateMachine {
  static getHandler(state: PaymentState): PaymentStateHandler {
    return PaymentStateRegistry.getHandler(state);
  }

  static canTransition(from: PaymentState, to: PaymentState): boolean {
    return PaymentStateRegistry.getHandler(from).canTransitionTo(to);
  }

  static requireTransition(from: PaymentState, to: PaymentState): void {
    if (!this.canTransition(from, to)) {
      throw new InvalidPaymentStateTransitionError(from, to);
    }
  }
}
