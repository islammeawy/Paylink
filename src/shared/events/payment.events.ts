/**
 * Canonical domain event envelope shared across PayLink modules.
 * Monetary values are always serialized as exact decimal strings (EGP).
 */
export interface DomainEventEnvelope<
  TType extends string = string,
  TPayload = unknown,
> {
  eventId: string;
  eventType: TType;
  occurredAt: string;
  correlationId: string;
  aggregateId: string;
  aggregateType: "Payment" | "Notification" | "BillerCallback" | "Reconciliation";
  payload: TPayload;
}

export const PAYMENT_EVENT_TYPES = {
  INITIATED: "payment.initiated",
  FUNDS_HELD: "payment.funds_held",
  SENT_TO_BILLER: "payment.sent_to_biller",
  COMPLETED: "payment.completed",
  FAILED: "payment.failed",
  UNKNOWN: "payment.unknown",
  REFUNDED: "payment.refunded",
  REJECTED: "payment.rejected",
} as const;

export type PaymentEventType =
  (typeof PAYMENT_EVENT_TYPES)[keyof typeof PAYMENT_EVENT_TYPES];

export interface PaymentInitiatedEventPayload {
  paymentId: string;
  customerId: string;
  agentId?: string;
  billerId: string;
  billerCode: string;
  serviceId: string;
  serviceCode: string;
  billReference: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  idempotencyKey: string;
}

export interface PaymentFundsHeldEventPayload {
  paymentId: string;
  customerId: string;
  walletId: string;
  totalAmount: string;
  heldAt: string;
}

export interface PaymentSentToBillerEventPayload {
  paymentId: string;
  customerId: string;
  billerCode: string;
  serviceCode: string;
  billReference: string;
  billAmount: string;
  sentAt: string;
}

export interface PaymentCompletedEventPayload {
  paymentId: string;
  customerId: string;
  agentId?: string;
  billerId: string;
  billerCode: string;
  serviceId: string;
  billReference: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  commissionAmount?: string;
  billerTransactionRef?: string;
  completedAt: string;
}

export interface PaymentFailedEventPayload {
  paymentId: string;
  customerId: string;
  billerId: string;
  billerCode: string;
  serviceId: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  errorCode?: string;
  failureReason: string;
  failedAt: string;
}

export interface PaymentUnknownEventPayload {
  paymentId: string;
  customerId: string;
  billerCode: string;
  serviceId: string;
  totalAmount: string;
  timeoutSeconds: number;
  markedUnknownAt: string;
}

export interface PaymentRefundedEventPayload {
  paymentId: string;
  customerId: string;
  totalAmount: string;
  reason: string;
  refundedAt: string;
}

export interface PaymentRejectedEventPayload {
  paymentId: string;
  customerId: string;
  reasonCode: string;
  reason: string;
  rejectedAt: string;
}

export type PaymentDomainEvent =
  | DomainEventEnvelope<
      typeof PAYMENT_EVENT_TYPES.INITIATED,
      PaymentInitiatedEventPayload
    >
  | DomainEventEnvelope<
      typeof PAYMENT_EVENT_TYPES.FUNDS_HELD,
      PaymentFundsHeldEventPayload
    >
  | DomainEventEnvelope<
      typeof PAYMENT_EVENT_TYPES.SENT_TO_BILLER,
      PaymentSentToBillerEventPayload
    >
  | DomainEventEnvelope<
      typeof PAYMENT_EVENT_TYPES.COMPLETED,
      PaymentCompletedEventPayload
    >
  | DomainEventEnvelope<
      typeof PAYMENT_EVENT_TYPES.FAILED,
      PaymentFailedEventPayload
    >
  | DomainEventEnvelope<
      typeof PAYMENT_EVENT_TYPES.UNKNOWN,
      PaymentUnknownEventPayload
    >
  | DomainEventEnvelope<
      typeof PAYMENT_EVENT_TYPES.REFUNDED,
      PaymentRefundedEventPayload
    >
  | DomainEventEnvelope<
      typeof PAYMENT_EVENT_TYPES.REJECTED,
      PaymentRejectedEventPayload
    >;
