import { ValidationError } from "../../../shared/errors";
import { Money } from "../../../shared/money";
import { PaymentState, PaymentStateMachine } from "./payment-state";
import type { PaymentStateHandler } from "./payment-state.pattern";

export interface PaymentProps {
  id: string;
  customerId: string;
  agentId?: string;
  inquiryId?: string;
  idempotencyKey: string;
  billerCode: string;
  serviceId: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  state: PaymentState;
  billerReference?: string;
  failureReason?: string;
}

export interface PaymentStateHistoryEntry {
  fromState: PaymentState;
  toState: PaymentState;
  cause: string;
  actorId: string;
  createdAt: Date;
}

export class Payment {
  readonly id: string;
  readonly customerId: string;
  readonly agentId?: string;
  readonly inquiryId?: string;
  readonly idempotencyKey: string;
  readonly billerCode: string;
  readonly serviceId: string;
  readonly billAmount: Money;
  readonly feeAmount: Money;
  readonly totalAmount: Money;
  private stateHandler: PaymentStateHandler;
  billerReference?: string;
  failureReason?: string;
  private readonly transitions: PaymentStateHistoryEntry[] = [];

  constructor(props: PaymentProps) {
    this.id = props.id;
    this.customerId = props.customerId;
    this.agentId = props.agentId;
    this.inquiryId = props.inquiryId;
    this.idempotencyKey = props.idempotencyKey;
    this.billerCode = props.billerCode;
    this.serviceId = props.serviceId;
    this.billAmount = Money.of(props.billAmount);
    this.feeAmount = Money.of(props.feeAmount);
    this.totalAmount = Money.of(props.totalAmount);
    this.stateHandler = PaymentStateMachine.getHandler(props.state);
    this.billerReference = props.billerReference;
    this.failureReason = props.failureReason;

    if (!this.totalAmount.equals(this.billAmount.add(this.feeAmount))) {
      throw new ValidationError(
        "Payment total must equal bill amount plus fee",
        "INVALID_PAYMENT_TOTAL",
      );
    }
  }

  get state(): PaymentState {
    return this.stateHandler.state;
  }

  get isTerminal(): boolean {
    return this.stateHandler.isTerminal;
  }

  get history(): readonly PaymentStateHistoryEntry[] {
    return Object.freeze([...this.transitions]);
  }

  allowedNextStates(): readonly PaymentState[] {
    return this.stateHandler.allowedNextStates();
  }

  canTransitionTo(nextState: PaymentState): boolean {
    return this.stateHandler.canTransitionTo(nextState);
  }

  transition(
    nextState: PaymentState,
    cause: string,
    actorId: string,
  ): void {
    const targetState = this.stateHandler.transitionTo(nextState);
    if (!cause.trim()) {
      throw new ValidationError(
        "Transition cause is required",
        "TRANSITION_CAUSE_REQUIRED",
      );
    }
    if (!actorId.trim()) {
      throw new ValidationError(
        "Transition actorId is required",
        "TRANSITION_ACTOR_REQUIRED",
      );
    }

    this.transitions.push({
      fromState: this.stateHandler.state,
      toState: targetState,
      cause: cause.trim(),
      actorId: actorId.trim(),
      createdAt: new Date(),
    });
    this.stateHandler = PaymentStateMachine.getHandler(targetState);
  }
}
