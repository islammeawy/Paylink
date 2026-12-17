import { Injectable } from "@nestjs/common";
import type { PayLinkDomainEvent } from "../../shared/events";
import type { BrokerEventHandler, MessageBrokerPort } from "./message-broker.port";

interface Subscription {
  queue: string;
  routingPattern: string;
  handler: BrokerEventHandler;
}

/**
 * In-memory topic-matching event bus used when RABBITMQ_URL is unset
 * (e.g. unit/E2E test environments without a live RabbitMQ container).
 */
@Injectable()
export class InMemoryMessageBroker implements MessageBrokerPort {
  private readonly subscriptions: Subscription[] = [];
  private connected = true;

  async publish(routingKey: string, event: PayLinkDomainEvent): Promise<void> {
    if (!this.connected) {
      return;
    }
    const matching = this.subscriptions.filter((sub) =>
      this.matchesTopic(sub.routingPattern, routingKey),
    );
    for (const sub of matching) {
      await sub.handler(event);
    }
  }

  async subscribe(
    queue: string,
    routingPattern: string,
    handler: BrokerEventHandler,
  ): Promise<void> {
    this.subscriptions.push({ queue, routingPattern, handler });
  }

  isConnected(): boolean {
    return this.connected;
  }

  async close(): Promise<void> {
    this.connected = false;
    this.subscriptions.length = 0;
  }

  private matchesTopic(pattern: string, routingKey: string): boolean {
    if (pattern === "#" || pattern === routingKey) {
      return true;
    }
    const patternParts = pattern.split(".");
    const keyParts = routingKey.split(".");
    for (let i = 0; i < patternParts.length; i += 1) {
      const part = patternParts[i];
      if (part === "#") {
        return true;
      }
      if (part !== "*" && part !== keyParts[i]) {
        return false;
      }
    }
    return patternParts.length === keyParts.length;
  }
}
