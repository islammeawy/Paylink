import { PrismaNotificationRepository } from "../../../src/modules/notifications/infrastructure/prisma-notification.repository";
import type { NotificationLogInput } from "../../../src/modules/notifications/application/notification.port";

describe("PrismaNotificationRepository event ordering", () => {
  it("ignores an older or duplicate payment outcome for the same payment/channel", async () => {
    const existing = {
      id: "notification-id",
      payload: { eventId: "newer-event", eventOccurredAt: "2026-12-13T12:00:00.000Z" },
    };
    const tx = {
      notificationLog: {
        findUnique: jest.fn().mockResolvedValue(existing),
        update: jest.fn(),
        create: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    const repository = new PrismaNotificationRepository(prisma as never);
    const input: NotificationLogInput = {
      notificationId: "notification-id",
      paymentId: "payment-1",
      channel: "SMS",
      recipient: "customer-1",
      template: "PAYMENT_REJECTED",
      variables: { reason: "old outcome" },
      eventId: "old-event",
      eventOccurredAt: "2026-12-13T11:00:00.000Z",
    };

    await expect(repository.prepareNotification(input)).resolves.toBe(false);
    await expect(repository.prepareNotification({
      ...input,
      eventId: "newer-event",
      eventOccurredAt: "2026-12-13T12:00:00.000Z",
    })).resolves.toBe(false);
    expect(tx.notificationLog.update).not.toHaveBeenCalled();
    expect(tx.notificationLog.create).not.toHaveBeenCalled();
  });
});
