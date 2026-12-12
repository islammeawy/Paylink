import { Inject, Injectable, OnModuleInit } from "@nestjs/common";
import { NotificationRetryPolicy } from "../domain";
import type { PayLinkDomainEvent } from "../../../shared/events";
import type {
  NotificationLogDto,
  NotificationService,
  QueueNotificationCommand,
} from "./notification.port";
import {
  NOTIFICATION_REPOSITORY,
  type NotificationRepositoryPort,
} from "./notification.repository.port";

export const NOTIFICATION_PROVIDER = Symbol("NOTIFICATION_PROVIDER");

export interface NotificationProvider {
  send(command: {
    channel: "SMS" | "PUSH" | "EMAIL";
    recipient: string;
    template: string;
    payload: Record<string, unknown>;
  }): Promise<void>;
}

@Injectable()
export class NotificationServiceImpl implements NotificationService, OnModuleInit {
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly repository: NotificationRepositoryPort,
    @Inject(NOTIFICATION_PROVIDER)
    private readonly provider: NotificationProvider,
  ) {}

  onModuleInit(): void {
    void this.processOutbox().catch(() => undefined);
    this.timer = setInterval(() => {
      void this.processOutbox().catch(() => undefined);
      void this.processPending().catch(() => undefined);
    }, 5_000);
    this.timer.unref();
  }

  async queue(command: QueueNotificationCommand): Promise<NotificationLogDto> {
    return this.repository.create(command);
  }

  async processPending(limit = 50): Promise<number> {
    const pending = await this.repository.findPending(limit);
    let processed = 0;

    for (const notification of pending) {
      try {
        await this.provider.send({
          channel: notification.channel,
          recipient: notification.recipient,
          template: notification.template,
          payload: notification.payload,
        });
        await this.repository.markSent(notification.id);
      } catch (error) {
        const attempts = NotificationRetryPolicy.nextAttempt(notification.attempts);
        const status = NotificationRetryPolicy.statusAfterFailure(attempts);
        await this.repository.markFailure(
          notification.id,
          attempts,
          error instanceof Error ? error.message : "Notification provider failure",
          status === "UNDELIVERED",
        );
      }
      processed++;
    }
    return processed;
  }

  async consume(event: PayLinkDomainEvent): Promise<void> {
    const payload = event.payload;
    const recipient =
      typeof payload.recipient === "string"
        ? payload.recipient
        : typeof payload.customerPhone === "string"
          ? payload.customerPhone
          : "unknown";

    await this.queue({
      paymentId:
        typeof payload.paymentId === "string"
          ? payload.paymentId
          : event.aggregateId,
      channel: "SMS",
      recipient,
      template: event.eventType,
      payload,
    });
  }

  private async processOutbox(): Promise<void> {
    const events = await this.repository.consumeOutbox(50);
    for (const event of events) {
      const payload =
        event.payload && typeof event.payload === "object"
          ? event.payload as Record<string, unknown>
          : {};
      try {
        await this.consume({
          eventType: event.eventType as PayLinkDomainEvent["eventType"],
          aggregateId: event.aggregateId,
          payload,
        });
        await this.repository.markOutboxPublished(event.id);
      } catch {
        // Payment commits are unaffected; the event remains available for retry.
      }
    }
  }
}
