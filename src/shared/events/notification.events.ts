import type { DomainEventEnvelope } from "./payment.events";

export const NOTIFICATION_EVENT_TYPES = {
  REQUESTED: "notification.requested",
  DELIVERED: "notification.delivered",
  FAILED: "notification.failed",
} as const;

export type NotificationEventType =
  (typeof NOTIFICATION_EVENT_TYPES)[keyof typeof NOTIFICATION_EVENT_TYPES];

export type NotificationChannel = "SMS" | "PUSH" | "EMAIL";

export type NotificationTemplateType =
  | "PAYMENT_COMPLETED"
  | "PAYMENT_FAILED_REFUNDED"
  | "PAYMENT_PENDING_UNKNOWN"
  | "PAYMENT_REJECTED";

export interface NotificationRequestedEventPayload {
  notificationId: string;
  paymentId: string;
  customerId: string;
  channels: NotificationChannel[];
  template: NotificationTemplateType;
  variables: Record<string, string>;
  requestedAt: string;
}

export interface NotificationDeliveryOutcomePayload {
  notificationId: string;
  paymentId: string;
  customerId: string;
  channel: NotificationChannel;
  attemptCount: number;
  status: "SENT" | "UNDELIVERED";
  errorMessage?: string;
  recordedAt: string;
}

export type NotificationDomainEvent =
  | DomainEventEnvelope<
      typeof NOTIFICATION_EVENT_TYPES.REQUESTED,
      NotificationRequestedEventPayload
    >
  | DomainEventEnvelope<
      typeof NOTIFICATION_EVENT_TYPES.DELIVERED,
      NotificationDeliveryOutcomePayload
    >
  | DomainEventEnvelope<
      typeof NOTIFICATION_EVENT_TYPES.FAILED,
      NotificationDeliveryOutcomePayload
    >;
