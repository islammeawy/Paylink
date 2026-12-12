import { randomUUID } from "node:crypto";
import { ValidationError } from "../../../shared/errors/domain-error";
import { Money, type MoneyInput } from "../../../shared/money";
import { PaymentStateHistoryEntry } from "./payment-state-history.entity";
import {
  type PaymentStateHandler,
  PaymentStateRegistry,
} from "./payment-state.pattern";
import {
  PaymentState,
  type PaymentTransitionMetadata,
} from "./payment-state.types";

export interface CreatePaymentProps {
  id: string;
  idempotencyKey: string;
  customerId: string;
  agentId?: string | null;
  billerId: string;
  billerCode: string;
  serviceId: string;
  serviceCode: string;
  inquiryId?: string | null;
  billReference: string;
  billAmount: MoneyInput;
  feeAmount: MoneyInput;
  totalAmount: MoneyInput;
  commissionAmount?: MoneyInput | null;
  actor?: string;
  cause?: string;
  createdAt?: Date;
  initialHistoryEntryId?: string;
}

export interface RehydratePaymentProps {
  id: string;
  idempotencyKey: string;
  customerId: string;
  agentId: string | null;
  billerId: string;
  billerCode: string;
  serviceId: string;
  serviceCode: string;
  inquiryId: string | null;
  billReference: string;
  billAmount: MoneyInput;
  feeAmount: MoneyInput;
  totalAmount: MoneyInput;
  commissionAmount: MoneyInput | null;
  state: PaymentState;
  billerReference: string | null;
  failureReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  stateHistory: PaymentStateHistoryEntry[];
}

function requireText(value: string | undefined | null, fieldName: string): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    throw new ValidationError(`${fieldName} is required`, "INVALID_PAYMENT_DATA");
  }
  return trimmed;
}

/**
 * Payment aggregate root enforcing Section 2.5 lifecycle transitions via the
 * State pattern and recording an append-only state transition history.
 */
export class Payment {
  public readonly id: string;
  public readonly idempotencyKey: string;
  public readonly customerId: string;
  public readonly agentId: string | null;
  public readonly billerId: string;
  public readonly billerCode: string;
  public readonly serviceId: string;
  public readonly serviceCode: string;
  public readonly inquiryId: string | null;
  public readonly billReference: string;
  public readonly billAmount: Money;
  public readonly feeAmount: Money;
  public readonly totalAmount: Money;
  public readonly commissionAmount: Money | null;
  public readonly createdAt: Date;

  private _stateHandler: PaymentStateHandler;
  private _billerReference: string | null;
  private _failureReason: string | null;
  private _updatedAt: Date;
  private readonly _stateHistory: PaymentStateHistoryEntry[];

  private constructor(props: {
    id: string;
    idempotencyKey: string;
    customerId: string;
    agentId: string | null;
    billerId: string;
    billerCode: string;
    serviceId: string;
    serviceCode: string;
    inquiryId: string | null;
    billReference: string;
    billAmount: Money;
    feeAmount: Money;
    totalAmount: Money;
    commissionAmount: Money | null;
    stateHandler: PaymentStateHandler;
    billerReference: string | null;
    failureReason: string | null;
    createdAt: Date;
    updatedAt: Date;
    stateHistory: PaymentStateHistoryEntry[];
  }) {
    this.id = props.id;
    this.idempotencyKey = props.idempotencyKey;
    this.customerId = props.customerId;
    this.agentId = props.agentId;
    this.billerId = props.billerId;
    this.billerCode = props.billerCode;
    this.serviceId = props.serviceId;
    this.serviceCode = props.serviceCode;
    this.inquiryId = props.inquiryId;
    this.billReference = props.billReference;
    this.billAmount = props.billAmount;
    this.feeAmount = props.feeAmount;
    this.totalAmount = props.totalAmount;
    this.commissionAmount = props.commissionAmount;
    this._stateHandler = props.stateHandler;
    this._billerReference = props.billerReference;
    this._failureReason = props.failureReason;
    this.createdAt = new Date(props.createdAt.getTime());
    this._updatedAt = new Date(props.updatedAt.getTime());
    this._stateHistory = [...props.stateHistory];
  }

  static create(props: CreatePaymentProps): Payment {
    const id = requireText(props.id, "Payment id");
    const idempotencyKey = requireText(props.idempotencyKey, "Idempotency key");
    const customerId = requireText(props.customerId, "Customer id");
    const billerId = requireText(props.billerId, "Biller id");
    const billerCode = requireText(props.billerCode, "Biller code").toUpperCase();
    const serviceId = requireText(props.serviceId, "Service id");
    const serviceCode = requireText(props.serviceCode, "Service code").toUpperCase();
    const billReference = requireText(props.billReference, "Bill reference");

    const billAmount = Money.of(props.billAmount);
    const feeAmount = Money.of(props.feeAmount);
    const totalAmount = Money.of(props.totalAmount);
    const commissionAmount =
      props.commissionAmount !== undefined && props.commissionAmount !== null
        ? Money.of(props.commissionAmount)
        : null;

    if (!billAmount.isPositive()) {
      throw new ValidationError(
        "Bill amount must be greater than zero",
        "INVALID_PAYMENT_AMOUNT",
      );
    }
    if (feeAmount.isNegative()) {
      throw new ValidationError(
        "Fee amount cannot be negative",
        "INVALID_PAYMENT_AMOUNT",
      );
    }
    if (!totalAmount.equals(billAmount.add(feeAmount))) {
      throw new ValidationError(
        "Total amount must equal billAmount + feeAmount",
        "INVALID_PAYMENT_AMOUNT",
      );
    }
    if (commissionAmount && commissionAmount.isNegative()) {
      throw new ValidationError(
        "Commission amount cannot be negative",
        "INVALID_PAYMENT_AMOUNT",
      );
    }

    const createdAt = props.createdAt ? new Date(props.createdAt.getTime()) : new Date();
    const initialEntry = PaymentStateHistoryEntry.create({
      id: props.initialHistoryEntryId ?? randomUUID(),
      paymentId: id,
      fromState: null,
      toState: PaymentState.INITIATED,
      cause: props.cause ?? "Payment request initiated",
      actor: props.actor ?? customerId,
      occurredAt: createdAt,
    });

    return new Payment({
      id,
      idempotencyKey,
      customerId,
      agentId: props.agentId?.trim() || null,
      billerId,
      billerCode,
      serviceId,
      serviceCode,
      inquiryId: props.inquiryId?.trim() || null,
      billReference,
      billAmount,
      feeAmount,
      totalAmount,
      commissionAmount,
      stateHandler: PaymentStateRegistry.getHandler(PaymentState.INITIATED),
      billerReference: null,
      failureReason: null,
      createdAt,
      updatedAt: createdAt,
      stateHistory: [initialEntry],
    });
  }

  static rehydrate(props: RehydratePaymentProps): Payment {
    return new Payment({
      id: props.id,
      idempotencyKey: props.idempotencyKey,
      customerId: props.customerId,
      agentId: props.agentId,
      billerId: props.billerId,
      billerCode: props.billerCode,
      serviceId: props.serviceId,
      serviceCode: props.serviceCode,
      inquiryId: props.inquiryId,
      billReference: props.billReference,
      billAmount: Money.of(props.billAmount),
      feeAmount: Money.of(props.feeAmount),
      totalAmount: Money.of(props.totalAmount),
      commissionAmount:
        props.commissionAmount !== null ? Money.of(props.commissionAmount) : null,
      stateHandler: PaymentStateRegistry.getHandler(props.state),
      billerReference: props.billerReference,
      failureReason: props.failureReason,
      createdAt: props.createdAt,
      updatedAt: props.updatedAt,
      stateHistory: props.stateHistory,
    });
  }

  get state(): PaymentState {
    return this._stateHandler.state;
  }

  get isTerminal(): boolean {
    return this._stateHandler.isTerminal;
  }

  get billerReference(): string | null {
    return this._billerReference;
  }

  get failureReason(): string | null {
    return this._failureReason;
  }

  get updatedAt(): Date {
    return new Date(this._updatedAt.getTime());
  }

  get stateHistory(): readonly PaymentStateHistoryEntry[] {
    return Object.freeze([...this._stateHistory]);
  }

  allowedNextStates(): readonly PaymentState[] {
    return this._stateHandler.allowedNextStates();
  }

  canTransitionTo(target: PaymentState): boolean {
    return this._stateHandler.canTransitionTo(target);
  }

  holdFunds(metadata: PaymentTransitionMetadata): PaymentStateHistoryEntry {
    const nextState = this._stateHandler.holdFunds();
    return this.commitTransition(nextState, metadata);
  }

  reject(metadata: PaymentTransitionMetadata): PaymentStateHistoryEntry {
    const nextState = this._stateHandler.reject();
    return this.commitTransition(nextState, metadata, {
      failureReason: metadata.failureReason ?? metadata.cause,
    });
  }

  sendToBiller(metadata: PaymentTransitionMetadata): PaymentStateHistoryEntry {
    const nextState = this._stateHandler.sendToBiller();
    return this.commitTransition(nextState, metadata);
  }

  confirmSuccess(metadata: PaymentTransitionMetadata): PaymentStateHistoryEntry {
    const nextState = this._stateHandler.confirmSuccess();
    return this.commitTransition(nextState, metadata, {
      billerReference: metadata.billerReference,
    });
  }

  markFailed(metadata: PaymentTransitionMetadata): PaymentStateHistoryEntry {
    const nextState = this._stateHandler.markFailed();
    return this.commitTransition(nextState, metadata, {
      failureReason: metadata.failureReason ?? metadata.cause,
    });
  }

  markUnknown(metadata: PaymentTransitionMetadata): PaymentStateHistoryEntry {
    const nextState = this._stateHandler.markUnknown();
    return this.commitTransition(nextState, metadata);
  }

  releaseHold(metadata: PaymentTransitionMetadata): PaymentStateHistoryEntry {
    const nextState = this._stateHandler.releaseHold();
    return this.commitTransition(nextState, metadata);
  }

  private commitTransition(
    nextState: PaymentState,
    metadata: PaymentTransitionMetadata,
    updates?: {
      billerReference?: string;
      failureReason?: string;
    },
  ): PaymentStateHistoryEntry {
    const occurredAt = metadata.occurredAt ?? new Date();
    const entry = PaymentStateHistoryEntry.create({
      id: metadata.historyEntryId ?? randomUUID(),
      paymentId: this.id,
      fromState: this.state,
      toState: nextState,
      cause: metadata.cause,
      actor: metadata.actor,
      occurredAt,
    });

    this._stateHandler = PaymentStateRegistry.getHandler(nextState);
    this._updatedAt = new Date(entry.occurredAt.getTime());
    if (updates?.billerReference !== undefined) {
      this._billerReference = updates.billerReference.trim() || null;
    }
    if (updates?.failureReason !== undefined) {
      this._failureReason = updates.failureReason.trim() || null;
    }
    this._stateHistory.push(entry);

    return entry;
  }
}
