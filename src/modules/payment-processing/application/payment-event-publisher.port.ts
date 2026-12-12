import type { PayLinkDomainEvent } from "../../../shared/events";

export const PAYMENT_EVENT_PUBLISHER_PORT = Symbol(
  "PAYMENT_EVENT_PUBLISHER_PORT",
);

/**
 * Outbound port for publishing completed payment and notification events
 * (backed by a transactional outbox / message broker in later phases).
 */
export interface PaymentEventPublisherPort {
  publish(event: PayLinkDomainEvent): Promise<void>;
  publishAll(events: readonly PayLinkDomainEvent[]): Promise<void>;
}
