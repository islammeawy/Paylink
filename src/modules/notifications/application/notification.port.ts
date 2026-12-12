export const NOTIFICATION_SERVICE = Symbol("NOTIFICATION_SERVICE");

export type NotificationChannel = "SMS" | "PUSH" | "EMAIL";

export interface QueueNotificationCommand {
  paymentId?: string;
  channel: NotificationChannel;
  recipient: string;
  template: string;
  payload: Record<string, unknown>;
}

export interface NotificationLogDto {
  id: string;
  paymentId?: string;
  channel: NotificationChannel;
  recipient: string;
  template: string;
  status: "PENDING" | "SENT" | "FAILED" | "UNDELIVERED";
  attempts: number;
  lastError?: string;
  payload: Record<string, unknown>;
}

export interface NotificationService {
  queue(command: QueueNotificationCommand): Promise<NotificationLogDto>;
  processPending(limit?: number): Promise<number>;
}
