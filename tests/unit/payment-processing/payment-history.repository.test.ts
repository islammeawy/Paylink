import { PAYMENT_EVENT_TYPES } from "../../../src/shared/events";
import { PrismaPaymentRepository } from "../../../src/modules/payment-processing/infrastructure/prisma-payment.repository";
import { PaymentState } from "../../../src/modules/payment-processing/domain";

describe("PrismaPaymentRepository payment state history", () => {
  it("sums bill amounts for completed and in-flight payments within the UTC day", async () => {
    const aggregate = jest.fn().mockResolvedValue({
      _sum: { billAmount: { toString: () => "150.5000" } },
    });
    const repository = new PrismaPaymentRepository({
      payment: { aggregate },
    } as never);
    const at = new Date("2026-12-15T23:45:00.000Z");

    await expect(repository.getDailyUsedAmount("customer-1", at)).resolves.toBe("150.5000");
    expect(aggregate).toHaveBeenCalledWith({
      where: {
        customerId: "customer-1",
        createdAt: {
          gte: new Date("2026-12-15T00:00:00.000Z"),
          lt: new Date("2026-12-16T00:00:00.000Z"),
        },
        state: {
          in: [
            PaymentState.INITIATED,
            PaymentState.FUNDS_HELD,
            PaymentState.SENT_TO_BILLER,
            PaymentState.UNKNOWN,
            PaymentState.COMPLETED,
          ],
        },
      },
      _sum: { billAmount: true },
    });
  });

  it("returns zero when the customer has no qualifying payments today", async () => {
    const aggregate = jest.fn().mockResolvedValue({ _sum: { billAmount: null } });
    const repository = new PrismaPaymentRepository({
      payment: { aggregate },
    } as never);

    await expect(repository.getDailyUsedAmount("customer-1")).resolves.toBe("0.00");
  });

  it("records the initial payment state in history and the outbox", async () => {
    const paymentCreate = jest.fn();
    const historyCreate = jest.fn();
    const outboxCreate = jest.fn();
    const tx = {
      payment: { create: paymentCreate },
      paymentStateHistory: { create: historyCreate },
      outboxEvent: { create: outboxCreate },
    };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const repository = new PrismaPaymentRepository(prisma as never);

    const created = await repository.createPayment({
      customerId: "customer-1",
      inquiryId: "inquiry-1",
      idempotencyKey: "key-1",
      billerCode: "TOPUPNET",
      serviceId: "service-1",
      billAmount: "20.00",
      feeAmount: "1.00",
      totalAmount: "21.00",
      state: PaymentState.INITIATED,
    });

    expect(historyCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        paymentId: created.id,
        fromState: PaymentState.INITIATED,
        toState: PaymentState.INITIATED,
        cause: "Payment initiated",
        actorId: "customer-1",
      }),
    });
    expect(outboxCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        aggregateId: created.id,
        eventType: PAYMENT_EVENT_TYPES.INITIATED,
      }),
    });
  });

  it("persists each valid transition and its corresponding outbox event", async () => {
    let state = PaymentState.INITIATED;
    const historyRows: Array<Record<string, unknown>> = [];
    const outboxRows: Array<Record<string, unknown>> = [];
    const tx = {
      payment: {
        findUnique: jest.fn(async () => ({
          id: "payment-1",
          state,
          customerId: "customer-1",
          billerCode: "TOPUPNET",
          serviceId: "service-1",
          billAmount: { toString: () => "20.00" },
          feeAmount: { toString: () => "1.00" },
          totalAmount: { toString: () => "21.00" },
          billerReference: null,
          failureReason: null,
        })),
        update: jest.fn(async ({ data }: { data: { state: PaymentState } }) => {
          state = data.state;
        }),
      },
      paymentStateHistory: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          historyRows.push(data);
        }),
      },
      outboxEvent: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          outboxRows.push(data);
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const repository = new PrismaPaymentRepository(prisma as never);

    await repository.transitionPayment("payment-1", PaymentState.FUNDS_HELD, "Reserved", "customer-1");
    await repository.transitionPayment("payment-1", PaymentState.SENT_TO_BILLER, "Submitted", "SYSTEM");
    await repository.transitionPayment("payment-1", PaymentState.COMPLETED, "Confirmed", "SYSTEM", "tx-1");

    expect(historyRows.map(({ fromState, toState }) => [fromState, toState])).toEqual([
      [PaymentState.INITIATED, PaymentState.FUNDS_HELD],
      [PaymentState.FUNDS_HELD, PaymentState.SENT_TO_BILLER],
      [PaymentState.SENT_TO_BILLER, PaymentState.COMPLETED],
    ]);
    expect(historyRows.map(({ cause, actorId }) => [cause, actorId])).toEqual([
      ["Reserved", "customer-1"],
      ["Submitted", "SYSTEM"],
      ["Confirmed", "SYSTEM"],
    ]);
    expect(outboxRows.map(({ eventType }) => eventType)).toEqual([
      PAYMENT_EVENT_TYPES.FUNDS_HELD,
      PAYMENT_EVENT_TYPES.SENT_TO_BILLER,
      PAYMENT_EVENT_TYPES.COMPLETED,
    ]);
  });
});
