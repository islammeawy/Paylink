import { Injectable } from "@nestjs/common";
import type { PayLinkDomainEvent } from "../../../shared/events";
import type { PaymentEventPublisherPort } from "../application";

/**
 * Phase 1 in-memory event publisher stub.
 * Captures emitted domain events until the transactional outbox and
 * event-driven broker integration are added in later phases.
 */
@Injectable()
export class StubPaymentEventPublisher implements PaymentEventPublisherPort {
  private readonly publishedEvents: PayLinkDomainEvent[] = [];

  async publish(event: PayLinkDomainEvent): Promise<void> {
    this.publishedEvents.push(event);
  }

  async publishAll(events: readonly PayLinkDomainEvent[]): Promise<void> {
    this.publishedEvents.push(...events);
  }

  getPublishedEvents(): readonly PayLinkDomainEvent[] {
    return [...this.publishedEvents];
  }

  clear(): void {
    this.publishedEvents.length = 0;
  }
}
