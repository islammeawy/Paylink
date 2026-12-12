import type { NotificationLogDto } from "./notification.port";

export const NOTIFICATION_REPOSITORY = Symbol("NOTIFICATION_REPOSITORY");

export interface NotificationRepositoryPort {
  create(notification: {
    paymentId?: string;
    channel: "SMS" | "PUSH" | "EMAIL";
    recipient: string;
    template: string;
    payload: Record<string, unknown>;
  }): Promise<NotificationLogDto>;
  findPending(limit: number): Promise<NotificationLogDto[]>;
  markSent(id: string): Promise<void>;
  markFailure(id: string, attempts: number, lastError: string, undelivered: boolean): Promise<void>;
  findOutboxEvent(id: string): Promise<{ id: string; payload: unknown } | null>;
  consumeOutbox(limit: number): Promise<Array<{ id: string; eventType: string; aggregateId: string; payload: unknown }>>;
  markOutboxPublished(id: string): Promise<void>;
}
