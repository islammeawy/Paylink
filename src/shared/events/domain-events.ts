export type PayLinkDomainEvent =
  | {
      eventType: "PaymentCompleted";
      aggregateId: string;
      payload: Record<string, unknown>;
    }
  | {
      eventType: "PaymentFailed";
      aggregateId: string;
      payload: Record<string, unknown>;
    }
  | {
      eventType: "PaymentRefunded";
      aggregateId: string;
      payload: Record<string, unknown>;
    }
  | {
      eventType: "PaymentUnknown";
      aggregateId: string;
      payload: Record<string, unknown>;
    };

export interface DomainEventConsumer {
  consume(event: PayLinkDomainEvent): Promise<void>;
}
