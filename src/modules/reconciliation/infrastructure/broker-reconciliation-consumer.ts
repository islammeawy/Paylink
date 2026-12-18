import { Inject, Injectable, OnModuleInit, Optional } from "@nestjs/common";
import {
  MESSAGE_BROKER_PORT,
  RECONCILIATION_QUEUE,
  type MessageBrokerPort,
} from "../../../infrastructure/messaging";
import {
  PAYMENT_EVENT_TYPES,
  type PayLinkDomainEvent,
} from "../../../shared/events";

export interface ObservedReconciliationEvent {
  eventId: string;
  eventType: string;
  paymentId: string;
  occurredAt: string;
}

const RECONCILABLE_EVENT_TYPES = new Set<string>([
  PAYMENT_EVENT_TYPES.COMPLETED,
  PAYMENT_EVENT_TYPES.FAILED,
  PAYMENT_EVENT_TYPES.UNKNOWN,
  PAYMENT_EVENT_TYPES.REFUNDED,
]);

/**
 * Subscribes ReconciliationModule to payment lifecycle events over
 * MessageBrokerPort (`reconciliation.payment-events`) with idempotent deduplication
 * by `eventId`, complementing nightly settlement CSV imports.
 */
@Injectable()
export class BrokerReconciliationConsumer implements OnModuleInit {
  private readonly seenEventIds = new Set<string>();
  private readonly observedEvents: ObservedReconciliationEvent[] = [];

  constructor(
    @Optional()
    @Inject(MESSAGE_BROKER_PORT)
    private readonly broker?: MessageBrokerPort,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.broker) {
      return;
    }

    try {
      await this.broker.subscribe(RECONCILIATION_QUEUE, "payment.#", (event) =>
        this.handleEvent(event),
      );
    } catch (error) {
      console.error("Failed to subscribe reconciliation broker consumer", error);
    }
  }

  async handleEvent(event: PayLinkDomainEvent): Promise<void> {
    if (!RECONCILABLE_EVENT_TYPES.has(event.eventType)) {
      return;
    }
    if (this.seenEventIds.has(event.eventId)) {
      return;
    }

    this.seenEventIds.add(event.eventId);
    this.observedEvents.push({
      eventId: event.eventId,
      eventType: event.eventType,
      paymentId: event.aggregateId,
      occurredAt: event.occurredAt,
    });
  }

  getObservedEvents(): readonly ObservedReconciliationEvent[] {
    return [...this.observedEvents];
  }

  clear(): void {
    this.seenEventIds.clear();
    this.observedEvents.length = 0;
  }
}
