import { PrismaPaymentRepository } from "../../../src/modules/payment-processing/infrastructure/prisma-payment.repository";

describe("PrismaPaymentRepository retry scheduling", () => {
  it("persists query attempts for one, five, and fifteen minutes after Unknown", async () => {
    const createMany = jest.fn().mockResolvedValue({ count: 3 });
    const repository = new PrismaPaymentRepository({
      retryAttempt: { createMany },
      systemConfig: { findUnique: jest.fn().mockResolvedValue(null) },
    } as never);
    const from = new Date("2026-12-13T12:00:00.000Z");

    await repository.scheduleUnknownRetries("payment-1", from);

    expect(createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ paymentId: "payment-1", attemptNo: 1, scheduledAt: new Date("2026-12-13T12:01:00.000Z") }),
        expect.objectContaining({ paymentId: "payment-1", attemptNo: 2, scheduledAt: new Date("2026-12-13T12:05:00.000Z") }),
        expect.objectContaining({ paymentId: "payment-1", attemptNo: 3, scheduledAt: new Date("2026-12-13T12:15:00.000Z") }),
      ],
      skipDuplicates: true,
    });
  });
});
