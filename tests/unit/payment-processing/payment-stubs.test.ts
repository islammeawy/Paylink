import { StubPaymentEventPublisher } from "../../../src/modules/payment-processing/infrastructure";
import { PAYMENT_EVENT_TYPES } from "../../../src/shared/events";

describe("PaymentProcessing Event Publisher Stub", () => {
  it("records and clears published domain events in memory", async () => {
    const publisher = new StubPaymentEventPublisher();
    const event = {
      eventId: "e1",
      eventType: PAYMENT_EVENT_TYPES.INITIATED,
      occurredAt: "2026-12-13T00:00:00.000Z",
      correlationId: "c1",
      aggregateId: "p1",
      aggregateType: "Payment" as const,
      payload: {
        paymentId: "p1",
        customerId: "cust-1",
        billerId: "b1",
        billerCode: "ELECTROCO",
        serviceId: "s1",
        serviceCode: "ELEC",
        billReference: "123456",
        billAmount: "350.00",
        feeAmount: "2.50",
        totalAmount: "352.50",
        idempotencyKey: "idem-1",
      },
    };

    await publisher.publish(event);
    expect(publisher.getPublishedEvents()).toHaveLength(1);

    await publisher.publishAll([event]);
    expect(publisher.getPublishedEvents()).toHaveLength(2);

    publisher.clear();
    expect(publisher.getPublishedEvents()).toHaveLength(0);
  });
});
