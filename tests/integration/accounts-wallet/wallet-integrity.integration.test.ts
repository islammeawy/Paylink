import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";

const runDb = process.env.RUN_DB_INTEGRATION === "true";
const describeDb = runDb ? describe : describe.skip;

describeDb("Accounts & Wallet PostgreSQL integrity", () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = new PrismaClient();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function createUserAndWallet() {
    const user = await prisma.user.create({
      data: {
        id: randomUUID(),
        phoneNumber: `+20${randomUUID().replaceAll("-", "").slice(0, 10)}`,
        fullName: "Integration Customer",
        tier: "BASIC",
        status: "ACTIVE",
        role: "CUSTOMER",
      },
    });
    const wallet = await prisma.wallet.create({
      data: { id: randomUUID(), userId: user.id, currency: "EGP" },
    });
    return { user, wallet };
  }

  it("rejects an unbalanced ledger transaction", async () => {
    const { wallet } = await createUserAndWallet();

    await expect(
      prisma.$transaction(async (tx) => {
        const transactionId = randomUUID();
        await tx.ledgerTransaction.create({
          data: {
            id: transactionId,
            transactionType: "TOP_UP",
            reference: `TOP-${randomUUID()}`,
            createdBy: "integration-test",
            reason: "Unbalanced test",
          },
        });
        await tx.ledgerEntry.create({
          data: {
            id: randomUUID(),
            transactionId,
            walletId: wallet.id,
            accountType: "CUSTOMER_AVAILABLE",
            direction: "CREDIT",
            amount: new Prisma.Decimal("100.00"),
            entryType: "TOP_UP",
          },
        });
      }),
    ).rejects.toThrow();
  });

  it("allows only one of two concurrent 700 EGP holds from 1000 EGP", async () => {
    const { wallet } = await createUserAndWallet();

    await prisma.$transaction(async (tx) => {
      const transactionId = randomUUID();
      await tx.ledgerTransaction.create({
        data: {
          id: transactionId,
          transactionType: "TOP_UP",
          reference: `TOP-${randomUUID()}`,
          createdBy: "integration-test",
          reason: "Seed available balance",
        },
      });
      await tx.ledgerEntry.createMany({
        data: [
          {
            id: randomUUID(),
            transactionId,
            walletId: wallet.id,
            accountType: "CUSTOMER_AVAILABLE",
            direction: "CREDIT",
            amount: new Prisma.Decimal("1000.00"),
            entryType: "TOP_UP",
          },
          {
            id: randomUUID(),
            transactionId,
            accountType: "SUSPENSE",
            direction: "DEBIT",
            amount: new Prisma.Decimal("1000.00"),
            entryType: "TOP_UP",
          },
        ],
      });
    });

    const hold = async (reference: string) =>
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "wallets" WHERE "id" = ${wallet.id} FOR UPDATE`;

        const entries = await tx.ledgerEntry.findMany({
          where: { walletId: wallet.id, accountType: "CUSTOMER_AVAILABLE" },
          select: { direction: true, amount: true },
        });
        let available = new Prisma.Decimal("0");
        for (const entry of entries) {
          available =
            entry.direction === "CREDIT"
              ? available.plus(entry.amount)
              : available.minus(entry.amount);
        }
        if (available.lessThan("700")) {
          throw new Error("INSUFFICIENT_FUNDS");
        }

        const transactionId = randomUUID();
        await tx.ledgerTransaction.create({
          data: {
            id: transactionId,
            transactionType: "HOLD_PLACED",
            reference,
            createdBy: "integration-test",
            reason: "Concurrent hold",
          },
        });
        await tx.ledgerEntry.createMany({
          data: [
            {
              id: randomUUID(),
              transactionId,
              walletId: wallet.id,
              accountType: "CUSTOMER_AVAILABLE",
              direction: "DEBIT",
              amount: new Prisma.Decimal("700.00"),
              entryType: "HOLD_PLACED",
            },
            {
              id: randomUUID(),
              transactionId,
              walletId: wallet.id,
              accountType: "CUSTOMER_HELD",
              direction: "CREDIT",
              amount: new Prisma.Decimal("700.00"),
              entryType: "HOLD_PLACED",
            },
          ],
        });
      });

    const outcomes = await Promise.allSettled([
      hold(`PAY-${randomUUID()}`),
      hold(`PAY-${randomUUID()}`),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === "rejected")).toHaveLength(1);
  });

  it("rolls back the whole hold transaction on ledger failure", async () => {
    const { wallet } = await createUserAndWallet();

    await expect(
      prisma.$transaction(async (tx) => {
        const transactionId = randomUUID();
        await tx.ledgerTransaction.create({
          data: {
            id: transactionId,
            transactionType: "HOLD_PLACED",
            reference: `PAY-${randomUUID()}`,
            createdBy: "integration-test",
            reason: "Rollback test",
          },
        });
        await tx.ledgerEntry.create({
          data: {
            id: randomUUID(),
            transactionId,
            walletId: wallet.id,
            accountType: "CUSTOMER_AVAILABLE",
            direction: "DEBIT",
            amount: new Prisma.Decimal("50.00"),
            entryType: "HOLD_PLACED",
          },
        });
        throw new Error("Force application rollback");
      }),
    ).rejects.toThrow("Force application rollback");

    const count = await prisma.ledgerEntry.count({
      where: { walletId: wallet.id },
    });
    expect(count).toBe(0);
  });

  it("rejects invalid and allows valid payment state transitions", async () => {
    const { user } = await createUserAndWallet();
    const payment = await prisma.payment.create({
      data: {
        id: randomUUID(),
        customerId: user.id,
        idempotencyKey: randomUUID(),
        billerCode: "ELECTROCO",
        serviceId: "integration-service",
        billAmount: new Prisma.Decimal("350.00"),
        feeAmount: new Prisma.Decimal("2.50"),
        totalAmount: new Prisma.Decimal("352.50"),
        state: "INITIATED",
      },
    });

    await expect(
      prisma.payment.update({
        where: { id: payment.id },
        data: { state: "UNKNOWN" },
      }),
    ).rejects.toThrow();

    await prisma.payment.update({
      where: { id: payment.id },
      data: { state: "FUNDS_HELD" },
    });
  });

  it("accepts a duplicate callback only once", async () => {
    const callbackKey = `callback-${randomUUID()}`;
    await prisma.billerCallbackEvent.create({
      data: {
        id: randomUUID(),
        billerCode: "TOPUPNET",
        callbackKey,
        payloadHash: randomUUID(),
        outcome: "PROCESSING",
      },
    });

    await expect(
      prisma.billerCallbackEvent.create({
        data: {
          id: randomUUID(),
          billerCode: "TOPUPNET",
          callbackKey,
          payloadHash: randomUUID(),
          outcome: "PROCESSING",
        },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });
});
