import type { DomainEventEnvelope } from "./payment.events";

export const BILLER_EVENT_TYPES = {
  CALLBACK_RECEIVED: "biller.callback.received",
  RECONCILIATION_RESOLVED: "reconciliation.payment.resolved",
} as const;

export type BillerEventType =
  (typeof BILLER_EVENT_TYPES)[keyof typeof BILLER_EVENT_TYPES];

export interface BillerCallbackReceivedEventPayload {
  callbackId: string;
  billerCode: string;
  paymentId?: string;
  paymentReference: string;
  billerTransactionRef?: string;
  status: "SUCCESS" | "FAILED";
  errorCode?: string;
  reason?: string;
  receivedAt: string;
}

export interface ReconciliationPaymentResolvedEventPayload {
  reconciliationRunId: string;
  paymentId: string;
  billerCode: string;
  resolution: "CONFIRMED" | "NOT_FOUND";
  billerTransactionRef?: string;
  reason?: string;
  resolvedAt: string;
}

export type BillerIntegrationDomainEvent =
  | DomainEventEnvelope<
      typeof BILLER_EVENT_TYPES.CALLBACK_RECEIVED,
      BillerCallbackReceivedEventPayload
    >
  | DomainEventEnvelope<
      typeof BILLER_EVENT_TYPES.RECONCILIATION_RESOLVED,
      ReconciliationPaymentResolvedEventPayload
    >;
