import type { PayLinkDomainEvent } from "../../shared/events";

export const MESSAGE_BROKER_PORT = Symbol("MESSAGE_BROKER_PORT");
export const PAYLINK_EVENTS_EXCHANGE = "paylink.events";
export const NOTIFICATIONS_QUEUE = "notifications.payment-events";
export const RECONCILIATION_QUEUE = "reconciliation.payment-events";

export type BrokerEventHandler = (
  event: PayLinkDomainEvent,
) => Promise<void> | void;

export interface MessageBrokerPort {
  publish(routingKey: string, event: PayLinkDomainEvent): Promise<void>;
  subscribe(
    queue: string,
    routingPattern: string,
    handler: BrokerEventHandler,
  ): Promise<void>;
  isConnected(): boolean;
  close(): Promise<void>;
}
