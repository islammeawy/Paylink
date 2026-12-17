import { Inject, Injectable } from "@nestjs/common";
import {
  MESSAGE_BROKER_PORT,
  type MessageBrokerPort,
} from "../../../infrastructure/messaging";
import type { PayLinkDomainEvent } from "../../../shared/events";
import type { PaymentEventPublisherPort } from "../application";

/**
 * Broker-backed PaymentEventPublisherPort implementation.
 * Publishes domain events to the configured MessageBrokerPort (RabbitMQ in Compose,
 * in-memory bus in isolated test environments) while keeping an inspectable log.
 */
@Injectable()
export class BrokerPaymentEventPublisher implements PaymentEventPublisherPort {
  private readonly publishedEvents: PayLinkDomainEvent[] = [];

  constructor(
    @Inject(MESSAGE_BROKER_PORT)
    private readonly broker: MessageBrokerPort,
  ) {}

  async publish(event: PayLinkDomainEvent): Promise<void> {
    this.publishedEvents.push(event);
    await this.broker.publish(event.eventType, event);
  }

  async publishAll(events: readonly PayLinkDomainEvent[]): Promise<void> {
    for (const event of events) {
      await this.publish(event);
    }
  }

  getPublishedEvents(): readonly PayLinkDomainEvent[] {
    return [...this.publishedEvents];
  }

  clear(): void {
    this.publishedEvents.length = 0;
  }
}
