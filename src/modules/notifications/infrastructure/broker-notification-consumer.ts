import {
  Inject,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import {
  MESSAGE_BROKER_PORT,
  NOTIFICATIONS_QUEUE,
  type MessageBrokerPort,
} from "../../../infrastructure/messaging";
import type { PayLinkDomainEvent } from "../../../shared/events";
import {
  NOTIFICATION_SERVICE,
  type NotificationService,
} from "../application/notification.port";

const DEFAULT_SUBSCRIBE_MAX_RETRIES = 5;
const DEFAULT_SUBSCRIBE_BACKOFF_MS = 1000;

/**
 * Subscribes NotificationsModule to domain payment events published on the
 * configured MessageBrokerPort (`RabbitMqMessageBroker` in Compose,
 * `InMemoryMessageBroker` in isolated tests), while preserving PostgreSQL
 * outbox polling (`NotificationWorker`) as a durable replay safety net.
 */
@Injectable()
export class BrokerNotificationConsumer
  implements OnModuleInit, OnModuleDestroy
{
  private retryTimer?: ReturnType<typeof setTimeout>;
  private destroyed = false;

  constructor(
    @Inject(NOTIFICATION_SERVICE)
    private readonly notifications: NotificationService,
    @Optional()
    @Inject(MESSAGE_BROKER_PORT)
    private readonly broker?: MessageBrokerPort,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.subscribeWithRetry();
  }

  onModuleDestroy(): void {
    this.destroyed = true;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
    }
  }

  async subscribeWithRetry(
    maxRetries = DEFAULT_SUBSCRIBE_MAX_RETRIES,
    baseDelayMs = DEFAULT_SUBSCRIBE_BACKOFF_MS,
  ): Promise<boolean> {
    if (!this.broker || this.destroyed) {
      return false;
    }

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      if (this.destroyed) {
        return false;
      }
      try {
        await this.broker.subscribe(NOTIFICATIONS_QUEUE, "payment.#", (event) =>
          this.handleEvent(event),
        );
        return true;
      } catch (error) {
        if (attempt === maxRetries || this.destroyed) {
          console.error(
            "Failed to subscribe notifications broker consumer after retries",
            error,
          );
          return false;
        }
        const delayMs = baseDelayMs * 2 ** attempt;
        await new Promise<void>((resolve) => {
          this.retryTimer = setTimeout(() => {
            this.retryTimer = undefined;
            resolve();
          }, delayMs);
          this.retryTimer.unref?.();
        });
      }
    }

    return false;
  }

  async handleEvent(event: PayLinkDomainEvent): Promise<void> {
    await this.notifications.consumePaymentEvent(event);
  }
}
