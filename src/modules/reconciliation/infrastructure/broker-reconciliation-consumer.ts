import {
  Inject,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import {
  MESSAGE_BROKER_PORT,
  RECONCILIATION_QUEUE,
  type MessageBrokerPort,
} from "../../../infrastructure/messaging";
import {
  PAYMENT_EVENT_TYPES,
  type PayLinkDomainEvent,
} from "../../../shared/events";
import {
  RECONCILIATION_REPOSITORY,
  type ReconciliationRepositoryPort,
} from "../application";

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

const DEFAULT_SUBSCRIBE_MAX_RETRIES = 5;
const DEFAULT_SUBSCRIBE_BACKOFF_MS = 1000;

/**
 * Subscribes ReconciliationModule to payment lifecycle events over
 * MessageBrokerPort (`reconciliation.payment-events`) with persistent
 * `eventId` deduplication (via `ReconciliationRepositoryPort.recordObservedEvent`
 * when DB persistence is available, plus in-memory fallback), complementing
 * nightly settlement CSV imports.
 */
@Injectable()
export class BrokerReconciliationConsumer
  implements OnModuleInit, OnModuleDestroy
{
  private readonly seenEventIds = new Set<string>();
  private readonly observedEvents: ObservedReconciliationEvent[] = [];
  private retryTimer?: ReturnType<typeof setTimeout>;
  private destroyed = false;

  constructor(
    @Optional()
    @Inject(MESSAGE_BROKER_PORT)
    private readonly broker?: MessageBrokerPort,
    @Optional()
    @Inject(RECONCILIATION_REPOSITORY)
    private readonly repository?: ReconciliationRepositoryPort,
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
        await this.broker.subscribe(
          RECONCILIATION_QUEUE,
          "payment.#",
          (event) => this.handleEvent(event),
        );
        return true;
      } catch (error) {
        if (attempt === maxRetries || this.destroyed) {
          console.error(
            "Failed to subscribe reconciliation broker consumer after retries",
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
    if (!RECONCILABLE_EVENT_TYPES.has(event.eventType)) {
      return;
    }
    if (this.seenEventIds.has(event.eventId)) {
      return;
    }

    const observed: ObservedReconciliationEvent = {
      eventId: event.eventId,
      eventType: event.eventType,
      paymentId: event.aggregateId,
      occurredAt: event.occurredAt,
    };

    if (this.repository?.recordObservedEvent) {
      const inserted = await this.repository.recordObservedEvent(observed);
      this.seenEventIds.add(event.eventId);
      if (!inserted) {
        return;
      }
    } else {
      this.seenEventIds.add(event.eventId);
    }

    this.observedEvents.push(observed);
  }

  getObservedEvents(): readonly ObservedReconciliationEvent[] {
    return [...this.observedEvents];
  }

  clear(): void {
    this.seenEventIds.clear();
    this.observedEvents.length = 0;
  }
}
