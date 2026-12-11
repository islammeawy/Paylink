import { NestFactory } from "@nestjs/core";
import type { INestApplicationContext } from "@nestjs/common";
import { AppModule } from "../../../src/app.module";
import { PrismaService } from "../../../src/infrastructure/database/prisma.service";
import { seedBillerCatalog } from "../../../src/modules/biller-catalog/infrastructure";
import {
  FEE_CALCULATOR,
  FeesCommissionsServiceImpl,
  type FeeCalculator,
} from "../../../src/modules/fees-commissions/application";
import { seedFeesAndCommissions } from "../../../src/modules/fees-commissions/infrastructure";
import { ConflictError, NotFoundError } from "../../../src/shared/errors";

describe("FeesCommissionsModule & PrismaFeesCommissionsRepository integration", () => {
  let context: INestApplicationContext;
  let feePort: FeeCalculator;
  let feesService: FeesCommissionsServiceImpl;
  let prisma: PrismaService;

  beforeAll(async () => {
    context = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });
    feePort = context.get<FeeCalculator>(FEE_CALCULATOR);
    feesService = context.get(FeesCommissionsServiceImpl);
    prisma = context.get(PrismaService);
  });

  afterAll(async () => {
    await context.close();
  });

  it("exports FEE_CALCULATOR token from FeesCommissionsModule via NestJS DI", () => {
    expect(feePort).toBeDefined();
    expect(feePort).toBe(feesService);
    expect(typeof feePort.calculateFee).toBe("function");
    expect(typeof feePort.calculateAgentCommission).toBe("function");
  });

  if (process.env.RUN_DB_INTEGRATION === "true") {
    describe("PostgreSQL persistence, runtime fee changes, and promotions", () => {
      const createdPromotionIds: string[] = [];

      afterAll(async () => {
        if (createdPromotionIds.length > 0) {
          await prisma.promotion.deleteMany({
            where: { id: { in: createdPromotionIds } },
          });
        }
      });

      it("seeds default fee configs idempotently and computes canonical fees & commissions", async () => {
        await seedBillerCatalog(prisma);
        await seedFeesAndCommissions(prisma);
        await seedFeesAndCommissions(prisma);

        const electro = await prisma.biller.findUniqueOrThrow({
          where: { code: "ELECTROCO" },
          include: { services: true },
        });
        const topup = await prisma.biller.findUniqueOrThrow({
          where: { code: "TOPUPNET" },
          include: { services: true },
        });
        const netco = await prisma.biller.findUniqueOrThrow({
          where: { code: "NETCO" },
          include: { services: true },
        });

        const elecFee = await feePort.calculateFee({
          billerId: electro.id,
          serviceId: electro.services[0].id,
          billAmount: "350.00",
        });
        expect(elecFee.feeAmount).toBe("2.50");
        expect(elecFee.totalAmount).toBe("352.50");

        const topupMin = await feePort.calculateFee({
          billerId: topup.id,
          serviceId: topup.services[0].id,
          billAmount: "50.00",
        });
        expect(topupMin.feeAmount).toBe("1.00");

        const topupRounded = await feePort.calculateFee({
          billerId: topup.id,
          serviceId: topup.services[0].id,
          billAmount: "101.00",
        });
        expect(topupRounded.feeAmount).toBe("1.52");

        const netcoLow = await feePort.calculateFee({
          billerId: netco.id,
          serviceId: netco.services[0].id,
          billAmount: "200.00",
        });
        expect(netcoLow.feeAmount).toBe("2.00");

        const netcoHigh = await feePort.calculateFee({
          billerId: netco.id,
          serviceId: netco.services[0].id,
          billAmount: "200.01",
        });
        expect(netcoHigh.feeAmount).toBe("4.00");

        const commission = await feePort.calculateAgentCommission({
          feeAmount: elecFee.feeAmount,
        });
        expect(commission.commissionAmount).toBe("1.00");
      });

      it("persists runtime fee updates without overwriting on reseed, and enforces one active promotion", async () => {
        await seedBillerCatalog(prisma);
        await seedFeesAndCommissions(prisma);

        const aqua = await prisma.biller.findUniqueOrThrow({
          where: { code: "AQUACO" },
          include: { services: true },
        });
        const aquaSvcId = aqua.services[0].id;
        const actor = { actorId: "int-admin", actorRole: "ADMIN" };

        await feesService.upsertFeeConfiguration(
          aquaSvcId,
          { strategyType: "FIXED", fixedFee: "3.75" },
          actor,
        );

        // Reseed must keep admin's runtime override intact
        await seedFeesAndCommissions(prisma);

        const updatedQuote = await feePort.calculateFee({
          billerId: aqua.id,
          serviceId: aquaSvcId,
          billAmount: "100.00",
        });
        expect(updatedQuote.feeAmount).toBe("3.75");

        // Restore canonical 2.50 EGP for AquaCo after verifying override
        await feesService.upsertFeeConfiguration(
          aquaSvcId,
          { strategyType: "FIXED", fixedFee: "2.50" },
          actor,
        );

        const promo = await feesService.setPromotion(
          {
            billerId: aqua.id,
            startDate: "2026-12-01T00:00:00.000Z",
            endDate: "2026-12-31T23:59:59.000Z",
          },
          actor,
        );
        createdPromotionIds.push(promo.id);

        const waivedQuote = await feePort.calculateFee({
          billerId: aqua.id,
          serviceId: aquaSvcId,
          billAmount: "100.00",
          at: new Date("2026-12-15T12:00:00.000Z"),
        });
        expect(waivedQuote.feeAmount).toBe("0.00");
        expect(waivedQuote.promotionApplied).toBe(true);

        const electro = await prisma.biller.findUniqueOrThrow({
          where: { code: "ELECTROCO" },
        });

        await expect(
          feesService.setPromotion(
            {
              billerId: electro.id,
              startDate: "2026-12-10T00:00:00.000Z",
              endDate: "2026-12-20T00:00:00.000Z",
            },
            actor,
          ),
        ).rejects.toThrow(ConflictError);

        await expect(
          feesService.upsertFeeConfiguration(
            "00000000-0000-4000-8000-000000000000",
            { strategyType: "FIXED", fixedFee: "2.50" },
            actor,
          ),
        ).rejects.toThrow(NotFoundError);
      });
    });
  }
});
