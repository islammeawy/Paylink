import {
  PAYMENT_EVENT_TYPES,
  type PaymentCompletedEventPayload,
  type PaymentDomainEvent,
} from "../../../src/shared/events";
import { NotificationServiceImpl } from "../../../src/modules/notifications/application/notification.service";
import type {
  NotificationLogInput,
  NotificationLogRecord,
  NotificationRepositoryPort,
} from "../../../src/modules/notifications/application/notification.port";
import { renderNotification } from "../../../src/modules/notifications/domain/message-templates";

const completed: PaymentDomainEvent = {
  eventId: "event-1",
  eventType: PAYMENT_EVENT_TYPES.COMPLETED,
  occurredAt: "2026-12-13T10:00:00.000Z",
  correlationId: "payment-1",
  aggregateId: "payment-1",
  aggregateType: "Payment",
  payload: {
    paymentId: "payment-1",
    customerId: "customer-1",
    billerId: "biller-1",
    billerCode: "TOPUPNET",
    serviceId: "service-1",
    billReference: "ref-1",
    billAmount: "20.00",
    feeAmount: "1.00",
    totalAmount: "21.00",
    billerTransactionRef: "tx-1",
    completedAt: "2026-12-13T10:00:00.000Z",
  } satisfies PaymentCompletedEventPayload,
};

function setup() {
  process.env.NOTIFICATION_CHANNELS = "SMS,PUSH,EMAIL";
  const repository: jest.Mocked<NotificationRepositoryPort> = {
    listPendingPaymentEvents: jest.fn().mockResolvedValue([]),
    markPaymentEventPublished: jest.fn(),
    prepareNotification: jest.fn().mockResolvedValue(true),
    claimDueNotifications: jest.fn().mockResolvedValue([]),
    finishNotification: jest.fn(),
  };
  const delivery = { deliver: jest.fn().mockResolvedValue(undefined) };
  return {
    service: new NotificationServiceImpl(repository, delivery),
    repository,
    delivery,
  };
}

describe("NotificationService Phase 3", () => {
  it("creates one deterministic SMS, push, and email log for a completed payment", async () => {
    const { service, repository } = setup();
    await service.consumePaymentEvent(completed);
    await service.consumePaymentEvent(completed);

    expect(repository.prepareNotification).toHaveBeenCalledTimes(6);
    const first = repository.prepareNotification.mock.calls[0][0] as NotificationLogInput;
    const duplicate = repository.prepareNotification.mock.calls[3][0] as NotificationLogInput;
    expect(first.notificationId).toBe(duplicate.notificationId);
    expect(first).toMatchObject({
      paymentId: "payment-1",
      recipient: "customer-1",
      template: "PAYMENT_COMPLETED",
      variables: { billerCode: "TOPUPNET", totalAmount: "21.00", billerReference: "tx-1" },
    });
  });

  it("renders reusable success and failure messages with reasons", () => {
    expect(renderNotification("PAYMENT_COMPLETED", {
      billerCode: "TOPUPNET", totalAmount: "21.00", billerReference: "tx-1",
    }).body).toContain("EGP 21.00");
    expect(renderNotification("PAYMENT_FAILED_REFUNDED", {
      billerCode: "TOPUPNET", totalAmount: "21.00", failureReason: "Biller declined",
    }).body).toContain("Biller declined");
    expect(renderNotification("PAYMENT_REJECTED", {
      billerCode: "TOPUPNET",
      totalAmount: "21.00",
      reason: "Daily payment limit exceeded",
    }).body).toContain("Daily payment limit exceeded");
    expect(renderNotification("PAYMENT_PENDING_UNKNOWN", {
      billerCode: "TOPUPNET",
      totalAmount: "21.00",
    }).body).toContain("still being checked");
  });

  it("retries failed deliveries three times then records undelivered without payment dependencies", async () => {
    const { service, repository, delivery } = setup();
    const log: NotificationLogRecord = {
      notificationId: "notif-1",
      paymentId: "payment-1",
      channel: "SMS",
      recipient: "customer-1",
      template: "PAYMENT_COMPLETED",
      variables: { totalAmount: "21.00" },
      attempts: 1,
      status: "PENDING",
    };
    delivery.deliver.mockRejectedValue(new Error("provider unavailable"));
    for (const attempts of [1, 2, 3]) {
      repository.claimDueNotifications.mockResolvedValueOnce([{ ...log, attempts }]);
      await service.poll();
    }
    expect(delivery.deliver).toHaveBeenCalledTimes(3);
    expect(repository.finishNotification.mock.calls.map(([id, status]) => [id, status])).toEqual([
      ["notif-1", "FAILED"],
      ["notif-1", "FAILED"],
      ["notif-1", "UNDELIVERED"],
    ]);
  });
});
