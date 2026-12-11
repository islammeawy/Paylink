import { NestFactory } from "@nestjs/core";
import type { INestApplicationContext } from "@nestjs/common";
import { AppModule } from "../../../src/app.module";
import { PrismaService } from "../../../src/infrastructure/database/prisma.service";
import {
  FRAUD_CHECKER,
  FraudChecksServiceImpl,
  type FraudChecker,
} from "../../../src/modules/fraud-checks/application";
import { seedFraudChecksConfig } from "../../../src/modules/fraud-checks/infrastructure";

describe("FraudChecksModule & PrismaFraudChecksRepository integration", () => {
  let context: INestApplicationContext;
  let fraudPort: FraudChecker;
  let fraudService: FraudChecksServiceImpl;
  let prisma: PrismaService;

  beforeAll(async () => {
    context = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });
    fraudPort = context.get<FraudChecker>(FRAUD_CHECKER);
    fraudService = context.get(FraudChecksServiceImpl);
    prisma = context.get(PrismaService);
  });

  afterAll(async () => {
    await context.close();
  });

  it("exports FRAUD_CHECKER token from FraudChecksModule via NestJS DI", () => {
    expect(fraudPort).toBeDefined();
    expect(fraudPort).toBe(fraudService);
    expect(typeof fraudPort.evaluate).toBe("function");
    expect(typeof fraudPort.isAccountBlocked).toBe("function");
  });

  if (process.env.RUN_DB_INTEGRATION === "true") {
    describe("PostgreSQL persistence, velocity blocking, and runtime limits", () => {
      const testCustomers = ["it-cust-vel", "it-cust-manual", "it-cust-race"];

      afterAll(async () => {
        await prisma.fraudBlock.deleteMany({
          where: { customerId: { in: testCustomers } },
        });
        await prisma.velocityAttempt.deleteMany({
          where: { customerId: { in: testCustomers } },
        });
        await fraudService.updateLimits(
          {
            basicDailyLimit: "5000.00",
            verifiedDailyLimit: "30000.00",
            minPaymentAmount: "5.00",
            maxPaymentAmount: "10000.00",
            velocityMaxAttempts: 5,
            velocityWindowSeconds: 60,
            velocityBlockMinutes: 10,
          },
          { actorId: "it-cleanup", actorRole: "ADMIN" },
        );
      });

      it("seeds defaults idempotently without overwriting runtime limit updates", async () => {
        await seedFraudChecksConfig(prisma);
        await fraudService.updateLimits(
          { basicDailyLimit: "6000.00" },
          { actorId: "it-admin", actorRole: "ADMIN" },
        );

        await seedFraudChecksConfig(prisma);
        const limits = await fraudService.getLimits();
        expect(limits.basicDailyLimit).toBe("6000.00");

        await fraudService.updateLimits(
          { basicDailyLimit: "5000.00" },
          { actorId: "it-admin", actorRole: "ADMIN" },
        );
      });

      it("persists velocity attempts and creates an auto-expiring 10-minute VELOCITY block on attempt 6", async () => {
        const t0 = new Date("2026-12-11T16:00:00.000Z");

        for (let i = 0; i < 5; i += 1) {
          const allowedRes = await fraudPort.evaluate({
            customerId: "it-cust-vel",
            userTier: "BASIC",
            billAmount: "50.00",
            dailyUsedAmount: "0.00",
            now: new Date(t0.getTime() + i * 5_000),
          });
          expect(allowedRes.allowed).toBe(true);
        }

        const t6 = new Date(t0.getTime() + 30_000);
        const blockedRes = await fraudPort.evaluate({
          customerId: "it-cust-vel",
          userTier: "BASIC",
          billAmount: "50.00",
          dailyUsedAmount: "0.00",
          now: t6,
        });

        expect(blockedRes.allowed).toBe(false);
        expect(blockedRes.reasonCode).toBe("VELOCITY_LIMIT_EXCEEDED");

        const statusActive = await fraudPort.isAccountBlocked(
          "it-cust-vel",
          new Date(t6.getTime() + 5 * 60_000),
        );
        expect(statusActive.isBlocked).toBe(true);
        expect(statusActive.blockType).toBe("VELOCITY");

        const statusExpired = await fraudPort.isAccountBlocked(
          "it-cust-vel",
          new Date(t6.getTime() + 10 * 60_000),
        );
        expect(statusExpired.isBlocked).toBe(false);
      });

      it("blocks and unblocks a customer manually in PostgreSQL", async () => {
        const created = await fraudService.blockCustomer(
          {
            customerId: "it-cust-manual",
            reason: "Support security review",
          },
          { actorId: "it-support", actorRole: "ADMIN" },
        );

        const blockedStatus = await fraudPort.isAccountBlocked("it-cust-manual");
        expect(blockedStatus.isBlocked).toBe(true);
        expect(blockedStatus.blockType).toBe("MANUAL");

        await fraudService.unblockCustomer(created.id, {
          actorId: "it-support",
          actorRole: "ADMIN",
          reason: "Cleared review",
        });

        const unblockedStatus =
          await fraudPort.isAccountBlocked("it-cust-manual");
        expect(unblockedStatus.isBlocked).toBe(false);
      });

      it("serializes concurrent velocity evaluations via PostgreSQL advisory lock without duplicate blocks", async () => {
        await seedFraudChecksConfig(prisma);
        const concurrentNow = new Date("2026-12-11T17:00:00.000Z");

        const results = await Promise.all(
          Array.from({ length: 8 }, () =>
            fraudPort.evaluate({
              customerId: "it-cust-race",
              userTier: "BASIC",
              billAmount: "25.00",
              dailyUsedAmount: "0.00",
              now: concurrentNow,
            }),
          ),
        );

        expect(results.filter((r) => r.allowed)).toHaveLength(5);
        expect(
          results.filter((r) => r.reasonCode === "VELOCITY_LIMIT_EXCEEDED"),
        ).toHaveLength(1);
        expect(
          results.filter((r) => r.reasonCode === "ACCOUNT_BLOCKED"),
        ).toHaveLength(2);

        const blocksInDb = await prisma.fraudBlock.findMany({
          where: {
            customerId: "it-cust-race",
            blockType: "VELOCITY",
            isActive: true,
          },
        });
        expect(blocksInDb).toHaveLength(1);

        const attemptsInDb = await prisma.velocityAttempt.count({
          where: { customerId: "it-cust-race" },
        });
        expect(attemptsInDb).toBe(6);
      });

      it("performs partial transactional system_configs updates without stale overwrites", async () => {
        await seedFraudChecksConfig(prisma);
        const beforeVerified = await prisma.systemConfig.findUniqueOrThrow({
          where: { key: "limits.verified_daily_limit" },
        });

        await fraudService.updateLimits(
          { basicDailyLimit: "6150.00" },
          { actorId: "it-partial-admin", actorRole: "ADMIN" },
        );

        const afterVerified = await prisma.systemConfig.findUniqueOrThrow({
          where: { key: "limits.verified_daily_limit" },
        });
        expect(afterVerified.updatedAt).toEqual(beforeVerified.updatedAt);
        expect(afterVerified.updatedBy).toEqual(beforeVerified.updatedBy);

        await Promise.all([
          fraudService.updateLimits(
            { basicDailyLimit: "6250.00" },
            { actorId: "admin-a", actorRole: "ADMIN" },
          ),
          fraudService.updateLimits(
            { verifiedDailyLimit: "32500.00" },
            { actorId: "admin-b", actorRole: "ADMIN" },
          ),
        ]);

        const mergedLimits = await fraudService.getLimits();
        expect(mergedLimits.basicDailyLimit).toBe("6250.00");
        expect(mergedLimits.verifiedDailyLimit).toBe("32500.00");
      });
    });
  }
});
