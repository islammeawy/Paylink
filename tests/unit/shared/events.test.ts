import {
  BILLER_EVENT_TYPES,
  NOTIFICATION_EVENT_TYPES,
  PAYMENT_EVENT_TYPES,
  type PayLinkDomainEvent,
} from "../../../src/shared/events";

describe("Shared Domain Event Contracts", () => {
  it("exposes canonical payment, notification, and biller event type constants", () => {
    expect(PAYMENT_EVENT_TYPES).toEqual({
      INITIATED: "payment.initiated",
      FUNDS_HELD: "payment.funds_held",
      SENT_TO_BILLER: "payment.sent_to_biller",
      COMPLETED: "payment.completed",
      FAILED: "payment.failed",
      UNKNOWN: "payment.unknown",
      REFUNDED: "payment.refunded",
      REJECTED: "payment.rejected",
    });

    expect(NOTIFICATION_EVENT_TYPES).toEqual({
      REQUESTED: "notification.requested",
      DELIVERED: "notification.delivered",
      FAILED: "notification.failed",
    });

    expect(BILLER_EVENT_TYPES).toEqual({
      CALLBACK_RECEIVED: "biller.callback.received",
      RECONCILIATION_RESOLVED: "reconciliation.payment.resolved",
    });
  });

  it("supports strongly typed event envelopes across modules", () => {
    const events: PayLinkDomainEvent[] = [
      {
        eventId: "evt-1",
        eventType: PAYMENT_EVENT_TYPES.COMPLETED,
        occurredAt: "2026-12-13T00:00:00.000Z",
        correlationId: "corr-1",
        aggregateId: "pay-1",
        aggregateType: "Payment",
        payload: {
          paymentId: "pay-1",
          customerId: "cust-1",
          billerId: "b1",
          billerCode: "ELECTROCO",
          serviceId: "s1",
          billReference: "123456",
          billAmount: "350.00",
          feeAmount: "2.50",
          totalAmount: "352.50",
          completedAt: "2026-12-13T00:00:00.000Z",
        },
      },
      {
        eventId: "evt-2",
        eventType: NOTIFICATION_EVENT_TYPES.REQUESTED,
        occurredAt: "2026-12-13T00:00:01.000Z",
        correlationId: "corr-1",
        aggregateId: "notif-1",
        aggregateType: "Notification",
        payload: {
          notificationId: "notif-1",
          paymentId: "pay-1",
          customerId: "cust-1",
          channels: ["SMS", "PUSH"],
          template: "PAYMENT_COMPLETED",
          variables: { totalAmount: "352.50" },
          requestedAt: "2026-12-13T00:00:01.000Z",
        },
      },
      {
        eventId: "evt-3",
        eventType: BILLER_EVENT_TYPES.CALLBACK_RECEIVED,
        occurredAt: "2026-12-13T00:00:02.000Z",
        correlationId: "corr-2",
        aggregateId: "cb-1",
        aggregateType: "BillerCallback",
        payload: {
          callbackId: "cb-1",
          billerCode: "TOPUPNET",
          paymentReference: "PL-100",
          status: "SUCCESS",
          receivedAt: "2026-12-13T00:00:02.000Z",
        },
      },
    ];

    expect(events).toHaveLength(3);
  });
});
