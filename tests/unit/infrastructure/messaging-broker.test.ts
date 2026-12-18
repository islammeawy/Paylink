import type { PayLinkDomainEvent } from "../../../src/shared/events";
import {
  InMemoryMessageBroker,
  NOTIFICATIONS_QUEUE,
  PAYLINK_EVENTS_EXCHANGE,
  RECONCILIATION_QUEUE,
  RabbitMqMessageBroker,
} from "../../../src/infrastructure/messaging";
import { BrokerPaymentEventPublisher } from "../../../src/modules/payment-processing/infrastructure/broker-payment-event-publisher";
import { BrokerNotificationConsumer } from "../../../src/modules/notifications/infrastructure/broker-notification-consumer";
import { BrokerReconciliationConsumer } from "../../../src/modules/reconciliation/infrastructure/broker-reconciliation-consumer";

function sampleCompletedEvent(id = "evt-1"): PayLinkDomainEvent {
  return {
    eventId: id,
    eventType: "payment.completed",
    occurredAt: "2026-12-17T00:00:00.000Z",
    correlationId: "corr-1",
    aggregateId: "PAY-1",
    aggregateType: "Payment",
    payload: {
      paymentId: "PAY-1",
      customerId: "CUST-1",
      billerId: "BILLER-1",
      billerCode: "ELECTROCO",
      serviceId: "SVC-1",
      billReference: "1234567890",
      billAmount: "100.00",
      feeAmount: "2.50",
      totalAmount: "102.50",
      billerTransactionRef: "ELEC-1",
      completedAt: "2026-12-17T00:00:00.000Z",
    },
  };
}

describe("Message Broker & Event-Driven Messaging", () => {
  it("routes payment events to both notifications and reconciliation subscribers in-memory", async () => {
    const broker = new InMemoryMessageBroker();
    const notificationEvents: PayLinkDomainEvent[] = [];
    const reconciliationEvents: PayLinkDomainEvent[] = [];

    await broker.subscribe(NOTIFICATIONS_QUEUE, "payment.*", (evt) => {
      notificationEvents.push(evt);
    });
    await broker.subscribe(RECONCILIATION_QUEUE, "payment.*", (evt) => {
      reconciliationEvents.push(evt);
    });

    const publisher = new BrokerPaymentEventPublisher(broker);
    const event = sampleCompletedEvent("evt-10");
    await publisher.publish(event);

    expect(notificationEvents).toHaveLength(1);
    expect(notificationEvents[0]?.eventId).toBe("evt-10");
    expect(reconciliationEvents).toHaveLength(1);
    expect(reconciliationEvents[0]?.eventId).toBe("evt-10");
    expect(publisher.getPublishedEvents()).toHaveLength(1);
  });

  it("publishes batch domain events to the broker", async () => {
    const broker = new InMemoryMessageBroker();
    const received: string[] = [];
    await broker.subscribe(NOTIFICATIONS_QUEUE, "payment.*", (evt) => {
      received.push(evt.eventId);
    });

    const publisher = new BrokerPaymentEventPublisher(broker);
    await publisher.publishAll([
      sampleCompletedEvent("evt-a"),
      sampleCompletedEvent("evt-b"),
    ]);

    expect(received).toEqual(["evt-a", "evt-b"]);
  });

  it("asserts durable RabbitMQ exchange, publishes messages, and consumes with ack", async () => {
    const ack = jest.fn();
    const nack = jest.fn();
    let consumerCallback:
      | ((msg: { content: Buffer } | null) => Promise<void>)
      | undefined;

    const fakeChannel = {
      assertExchange: jest.fn().mockResolvedValue(undefined),
      assertQueue: jest.fn().mockResolvedValue({ queue: NOTIFICATIONS_QUEUE }),
      bindQueue: jest.fn().mockResolvedValue(undefined),
      publish: jest.fn().mockReturnValue(true),
      consume: jest.fn().mockImplementation(async (_q, cb) => {
        consumerCallback = cb;
      }),
      ack,
      nack,
      close: jest.fn().mockResolvedValue(undefined),
    };

    const fakeConnection = {
      createChannel: jest.fn().mockResolvedValue(fakeChannel),
      close: jest.fn().mockResolvedValue(undefined),
    };

    const connectFn = jest.fn().mockResolvedValue(fakeConnection);
    const broker = new RabbitMqMessageBroker("amqp://paylink:paylink@localhost:5672", connectFn);

    const handled: PayLinkDomainEvent[] = [];
    await broker.subscribe(NOTIFICATIONS_QUEUE, "payment.*", (evt) => {
      handled.push(evt);
    });

    const event = sampleCompletedEvent("evt-rmq-1");
    await broker.publish(event.eventType, event);

    expect(fakeChannel.assertExchange).toHaveBeenCalledWith(
      PAYLINK_EVENTS_EXCHANGE,
      "topic",
      { durable: true },
    );
    expect(fakeChannel.publish).toHaveBeenCalledWith(
      PAYLINK_EVENTS_EXCHANGE,
      "payment.completed",
      expect.any(Buffer),
      expect.objectContaining({ persistent: true }),
    );

    expect(consumerCallback).toBeDefined();
    await consumerCallback?.({ content: Buffer.from(JSON.stringify(event)) });
    expect(handled).toHaveLength(1);
    expect(ack).toHaveBeenCalledTimes(1);

    await broker.close();
    expect(fakeChannel.close).toHaveBeenCalledTimes(1);
    expect(fakeConnection.close).toHaveBeenCalledTimes(1);
  });

  it("delivers payment events via InMemoryMessageBroker to Notifications and Reconciliation consumers idempotently", async () => {
    const broker = new InMemoryMessageBroker();
    const consumePaymentEvent = jest.fn().mockResolvedValue(undefined);
    const notificationConsumer = new BrokerNotificationConsumer(
      { consumePaymentEvent, poll: jest.fn().mockResolvedValue(undefined) },
      broker,
    );
    const reconciliationConsumer = new BrokerReconciliationConsumer(broker);

    await notificationConsumer.onModuleInit();
    await reconciliationConsumer.onModuleInit();

    const event = sampleCompletedEvent("evt-dual-1");
    await broker.publish(event.eventType, event);
    // Duplicate delivery of same eventId must be deduplicated by reconciliation consumer
    await broker.publish(event.eventType, event);

    expect(consumePaymentEvent).toHaveBeenCalledTimes(2);
    expect(consumePaymentEvent).toHaveBeenCalledWith(event);
    expect(reconciliationConsumer.getObservedEvents()).toEqual([
      {
        eventId: "evt-dual-1",
        eventType: "payment.completed",
        paymentId: "PAY-1",
        occurredAt: "2026-12-17T00:00:00.000Z",
      },
    ]);
  });
});
