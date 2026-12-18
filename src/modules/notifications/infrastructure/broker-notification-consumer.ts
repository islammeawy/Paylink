import { Inject, Injectable, OnModuleInit, Optional } from "@nestjs/common";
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

/**
 * Subscribes NotificationsModule to domain payment events published on the
 * configured MessageBrokerPort (`RabbitMqMessageBroker` in Compose,
 * `InMemoryMessageBroker` in isolated tests), while preserving outbox polling.
 */
@Injectable()
export class BrokerNotificationConsumer implements OnModuleInit {
  constructor(
    @Inject(NOTIFICATION_SERVICE)
    private readonly notifications: NotificationService,
    @Optional()
    @Inject(MESSAGE_BROKER_PORT)
    private readonly broker?: MessageBrokerPort,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.broker) {
      return;
    }

    try {
      await this.broker.subscribe(NOTIFICATIONS_QUEUE, "payment.#", (event) =>
        this.handleEvent(event),
      );
    } catch (error) {
      console.error("Failed to subscribe notifications broker consumer", error);
    }
  }

  async handleEvent(event: PayLinkDomainEvent): Promise<void> {
    await this.notifications.consumePaymentEvent(event);
  }
}
