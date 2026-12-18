import type {
  NotificationChannel,
  NotificationTemplateType,
} from "../../../shared/events";
import type { PayLinkDomainEvent } from "../../../shared/events";

export const NOTIFICATION_SERVICE = Symbol("NOTIFICATION_SERVICE");
export const NOTIFICATION_DELIVERY_PORT = Symbol("NOTIFICATION_DELIVERY_PORT");
export const NOTIFICATION_REPOSITORY = Symbol("NOTIFICATION_REPOSITORY");

export interface NotificationDeliveryRequest {
  notificationId: string;
  paymentId: string;
  channel: NotificationChannel;
  recipient: string;
  template: NotificationTemplateType;
  variables: Record<string, string>;
}

export interface NotificationDeliveryPort {
  deliver(request: NotificationDeliveryRequest): Promise<void>;
}

export interface NotificationLogInput extends NotificationDeliveryRequest {
  eventId: string;
  eventOccurredAt: string;
}

export interface NotificationLogRecord extends NotificationDeliveryRequest {
  attempts: number;
  status: "PENDING" | "SENT" | "FAILED" | "UNDELIVERED";
  lastError?: string;
}

export interface PaymentOutboxRecord {
  id: string;
  aggregateId: string;
  eventType: string;
  payload: unknown;
  createdAt: Date;
}

export interface NotificationRepositoryPort {
  listPendingPaymentEvents(limit: number): Promise<PaymentOutboxRecord[]>;
  markPaymentEventPublished(eventId: string): Promise<void>;
  prepareNotification(input: NotificationLogInput): Promise<boolean>;
  claimDueNotifications(now: Date, retryDelayMs: number, limit: number): Promise<NotificationLogRecord[]>;
  finishNotification(
    notificationId: string,
    status: "SENT" | "FAILED" | "UNDELIVERED",
    error?: string,
  ): Promise<void>;
  listNotifications?(filter?: {
    recipient?: string;
    paymentId?: string;
  }): Promise<NotificationLogRecord[]>;
  findNotification?(notificationId: string): Promise<NotificationLogRecord | null>;
}

export interface NotificationService {
  consumePaymentEvent(event: PayLinkDomainEvent): Promise<void>;
  poll(): Promise<void>;
  listNotifications?(filter?: {
    recipient?: string;
    paymentId?: string;
  }): Promise<NotificationLogRecord[]>;
  getNotification?(notificationId: string): Promise<NotificationLogRecord>;
}
