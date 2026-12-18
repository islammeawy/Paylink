import { Injectable, OnModuleDestroy } from "@nestjs/common";
import * as amqp from "amqplib";
import type { PayLinkDomainEvent } from "../../shared/events";
import {
  PAYLINK_EVENTS_EXCHANGE,
  type BrokerEventHandler,
  type MessageBrokerPort,
} from "./message-broker.port";

export interface AmqpMessageLike {
  content: Buffer;
}

export interface AmqpChannelLike {
  on?(event: string, listener: (...args: unknown[]) => void): void;
  assertExchange(
    exchange: string,
    type: string,
    options?: { durable?: boolean },
  ): Promise<unknown>;
  assertQueue(
    queue: string,
    options?: { durable?: boolean },
  ): Promise<unknown>;
  bindQueue(
    queue: string,
    source: string,
    pattern: string,
  ): Promise<unknown>;
  publish(
    exchange: string,
    routingKey: string,
    content: Buffer,
    options?: { persistent?: boolean; contentType?: string },
  ): boolean;
  consume(
    queue: string,
    onMessage: (msg: AmqpMessageLike | null) => Promise<void> | void,
  ): Promise<unknown>;
  ack(message: AmqpMessageLike): void;
  nack(message: AmqpMessageLike, allUpTo?: boolean, requeue?: boolean): void;
  close(): Promise<void>;
}

export interface AmqpConnectionLike {
  on?(event: string, listener: (...args: unknown[]) => void): void;
  createChannel(): Promise<AmqpChannelLike>;
  close(): Promise<void>;
}

export type AmqpConnectFn = (url: string) => Promise<AmqpConnectionLike>;

const defaultConnectFn: AmqpConnectFn = async (url: string) =>
  (await amqp.connect(url)) as unknown as AmqpConnectionLike;

/**
 * RabbitMQ (AMQP 0-9-1) topic-exchange message broker implementation.
 * Connects lazily on first publish/subscribe so container startup order never crashes the app.
 */
@Injectable()
export class RabbitMqMessageBroker implements MessageBrokerPort, OnModuleDestroy {
  private connection?: AmqpConnectionLike;
  private channel?: AmqpChannelLike;
  private connecting?: Promise<AmqpChannelLike>;

  constructor(
    private readonly url: string,
    private readonly connectFn: AmqpConnectFn = defaultConnectFn,
  ) {}

  async publish(routingKey: string, event: PayLinkDomainEvent): Promise<void> {
    const channel = await this.ensureChannel();
    const payload = Buffer.from(JSON.stringify(event), "utf8");
    channel.publish(PAYLINK_EVENTS_EXCHANGE, routingKey, payload, {
      persistent: true,
      contentType: "application/json",
    });
  }

  async subscribe(
    queue: string,
    routingPattern: string,
    handler: BrokerEventHandler,
  ): Promise<void> {
    const channel = await this.ensureChannel();
    await channel.assertQueue(queue, { durable: true });
    await channel.bindQueue(queue, PAYLINK_EVENTS_EXCHANGE, routingPattern);
    await channel.consume(queue, async (message) => {
      if (!message) {
        return;
      }
      let parsed: PayLinkDomainEvent;
      try {
        parsed = JSON.parse(message.content.toString("utf8")) as PayLinkDomainEvent;
      } catch {
        channel.nack(message, false, false);
        return;
      }
      try {
        await handler(parsed);
        channel.ack(message);
      } catch {
        channel.nack(message, false, true);
      }
    });
  }

  isConnected(): boolean {
    return this.channel !== undefined;
  }

  async onModuleDestroy(): Promise<void> {
    await this.close();
  }

  async close(): Promise<void> {
    const channel = this.channel;
    const connection = this.connection;
    this.channel = undefined;
    this.connection = undefined;
    this.connecting = undefined;
    if (channel) {
      await channel.close();
    }
    if (connection) {
      await connection.close();
    }
  }

  private async ensureChannel(): Promise<AmqpChannelLike> {
    if (this.channel) {
      return this.channel;
    }
    if (this.connecting) {
      return this.connecting;
    }
    this.connecting = (async () => {
      const connection = await this.connectFn(this.url);
      const channel = await connection.createChannel();
      await channel.assertExchange(PAYLINK_EVENTS_EXCHANGE, "topic", {
        durable: true,
      });
      this.connection = connection;
      this.channel = channel;
      const resetState = () => {
        if (this.channel === channel) {
          this.channel = undefined;
        }
        if (this.connection === connection) {
          this.connection = undefined;
        }
      };
      channel.on?.("close", resetState);
      channel.on?.("error", resetState);
      connection.on?.("close", resetState);
      connection.on?.("error", resetState);
      return channel;
    })();
    try {
      return await this.connecting;
    } finally {
      this.connecting = undefined;
    }
  }
}
