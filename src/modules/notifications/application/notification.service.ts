import { createHash } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { NotFoundError } from "../../../shared/errors";
import {
  PAYMENT_EVENT_TYPES,
  type PayLinkDomainEvent,
  type NotificationChannel,
  type NotificationTemplateType,
} from "../../../shared/events";
import {
  NOTIFICATION_DELIVERY_PORT,
  NOTIFICATION_REPOSITORY,
  type NotificationDeliveryPort,
  type NotificationLogInput,
  type NotificationRepositoryPort,
  type NotificationService,
} from "./notification.port";

const MAX_DELIVERY_ATTEMPTS = 3;

@Injectable()
export class NotificationServiceImpl implements NotificationService {
  private readonly channels = this.configuredChannels();
  private readonly retryDelayMs = this.configuredRetryDelay();

  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly repository: NotificationRepositoryPort,
    @Inject(NOTIFICATION_DELIVERY_PORT)
    private readonly delivery: NotificationDeliveryPort,
  ) {}

  async consumePaymentEvent(event: PayLinkDomainEvent): Promise<void> {
    const notification = this.mapEvent(event);
    if (!notification) return;

    const eventTime = this.eventTime(event);
    for (const channel of this.channels) {
      const input: NotificationLogInput = {
        notificationId: this.notificationId(event.aggregateId, channel),
        paymentId: event.aggregateId,
        channel,
        // Student 1's contact resolver/provider is not part of the current public ports.
        // Provider adapters can resolve this customer ID to a channel address.
        recipient: notification.customerId,
        template: notification.template,
        variables: notification.variables,
        eventId: event.eventId,
        eventOccurredAt: eventTime,
      };
      await this.repository.prepareNotification(input);
    }
  }

  async poll(): Promise<void> {
    const events = await this.repository.listPendingPaymentEvents(100);
    for (const row of events) {
      try {
        const event = this.fromOutbox(row);
        await this.consumePaymentEvent(event);
        await this.repository.markPaymentEventPublished(row.id);
      } catch (error) {
        // Leave the outbox item pending for the next poll; delivery is isolated below.
        console.error("Notification outbox event could not be processed", error);
      }
    }

    const notifications = await this.repository.claimDueNotifications(
      new Date(),
      this.retryDelayMs,
      100,
    );
    for (const notification of notifications) {
      try {
        await this.delivery.deliver(notification);
        await this.repository.finishNotification(notification.notificationId, "SENT");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Notification provider failed";
        await this.repository.finishNotification(
          notification.notificationId,
          notification.attempts >= MAX_DELIVERY_ATTEMPTS ? "UNDELIVERED" : "FAILED",
          message,
        );
      }
    }
  }

  async listNotifications(filter?: {
    recipient?: string;
    paymentId?: string;
  }) {
    if (!this.repository.listNotifications) {
      return [];
    }
    return this.repository.listNotifications(filter);
  }

  async getNotification(notificationId: string) {
    const found = this.repository.findNotification
      ? await this.repository.findNotification(notificationId)
      : null;
    if (!found) {
      throw new NotFoundError(
        "Notification not found",
        "NOTIFICATION_NOT_FOUND",
        { notificationId },
      );
    }
    return found;
  }

  private mapEvent(
    event: PayLinkDomainEvent,
  ): { customerId: string; template: NotificationTemplateType; variables: Record<string, string> } | null {
    if (event.eventType === PAYMENT_EVENT_TYPES.COMPLETED) {
      return {
        customerId: event.payload.customerId,
        template: "PAYMENT_COMPLETED",
        variables: {
          billerCode: event.payload.billerCode,
          totalAmount: event.payload.totalAmount,
          billerReference: event.payload.billerTransactionRef ?? "",
        },
      };
    }
    if (event.eventType === PAYMENT_EVENT_TYPES.FAILED) {
      return {
        customerId: event.payload.customerId,
        template: "PAYMENT_FAILED_REFUNDED",
        variables: {
          billerCode: event.payload.billerCode,
          totalAmount: event.payload.totalAmount,
          failureReason: event.payload.failureReason,
        },
      };
    }
    if (event.eventType === PAYMENT_EVENT_TYPES.REJECTED) {
      const payload = event.payload as unknown as {
        customerId: string;
        billerCode?: string;
        totalAmount?: string;
        reason: string;
      };
      return {
        customerId: payload.customerId,
        template: "PAYMENT_REJECTED",
        variables: {
          billerCode: payload.billerCode ?? "",
          totalAmount: payload.totalAmount ?? "",
          reason: payload.reason,
        },
      };
    }
    return null;
  }

  private fromOutbox(row: { id: string; aggregateId: string; eventType: string; payload: unknown; createdAt: Date }): PayLinkDomainEvent {
    const payload = row.payload as Record<string, unknown>;
    return {
      eventId: row.id,
      eventType: row.eventType,
      occurredAt: row.createdAt.toISOString(),
      correlationId: row.aggregateId,
      aggregateId: row.aggregateId,
      aggregateType: "Payment",
      payload,
    } as unknown as PayLinkDomainEvent;
  }

  private eventTime(event: PayLinkDomainEvent): string {
    if (event.eventType === PAYMENT_EVENT_TYPES.COMPLETED) return event.payload.completedAt ?? event.occurredAt;
    if (event.eventType === PAYMENT_EVENT_TYPES.FAILED) return event.payload.failedAt ?? event.occurredAt;
    if (event.eventType === PAYMENT_EVENT_TYPES.REJECTED) return event.payload.rejectedAt ?? event.occurredAt;
    return event.occurredAt;
  }

  private notificationId(paymentId: string, channel: NotificationChannel): string {
    const hex = createHash("sha256").update(`${paymentId}:${channel}`).digest("hex").slice(0, 32).split("");
    hex[12] = "5";
    hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
    const value = hex.join("");
    return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
  }

  private configuredChannels(): NotificationChannel[] {
    const value = process.env.NOTIFICATION_CHANNELS ?? "SMS,PUSH";
    const valid = new Set<NotificationChannel>(["SMS", "PUSH", "EMAIL"]);
    const channels = value.split(",").map((channel) => channel.trim().toUpperCase()).filter((channel): channel is NotificationChannel => valid.has(channel as NotificationChannel));
    return channels.length ? [...new Set(channels)] : ["SMS", "PUSH"];
  }

  private configuredRetryDelay(): number {
    const value = Number(process.env.NOTIFICATION_RETRY_DELAY_MS ?? "5000");
    return Number.isFinite(value) && value >= 0 ? value : 5000;
  }
}
