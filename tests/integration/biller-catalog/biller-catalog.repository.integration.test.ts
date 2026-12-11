import { randomUUID } from "node:crypto";
import { NestFactory } from "@nestjs/core";
import type { INestApplicationContext } from "@nestjs/common";
import { AppModule } from "../../../src/app.module";
import { PrismaService } from "../../../src/infrastructure/database/prisma.service";
import {
  BILLER_CATALOG_SERVICE,
  BillerCatalogServiceImpl,
  type BillerCatalogService,
} from "../../../src/modules/biller-catalog/application";
import { Biller, BillerServiceEntity } from "../../../src/modules/biller-catalog/domain";
import {
  PrismaBillerCatalogRepository,
  seedBillerCatalog,
} from "../../../src/modules/biller-catalog/infrastructure";
import { ConflictError, ServiceUnavailableError } from "../../../src/shared/errors";

describe("BillerCatalogModule & PrismaBillerCatalogRepository integration", () => {
  let context: INestApplicationContext;
  let catalogPort: BillerCatalogService;
  let catalogService: BillerCatalogServiceImpl;
  let repository: PrismaBillerCatalogRepository;
  let prisma: PrismaService;

  beforeAll(async () => {
    context = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });
    catalogPort = context.get<BillerCatalogService>(BILLER_CATALOG_SERVICE);
    catalogService = context.get(BillerCatalogServiceImpl);
    repository = context.get(PrismaBillerCatalogRepository);
    prisma = context.get(PrismaService);
  });

  afterAll(async () => {
    await context.close();
  });

  it("exports BILLER_CATALOG_SERVICE token from BillerCatalogModule via NestJS DI", () => {
    expect(catalogPort).toBeDefined();
    expect(catalogPort).toBe(catalogService);
    expect(typeof catalogPort.listActiveBillers).toBe("function");
    expect(typeof catalogPort.getServiceConfig).toBe("function");
    expect(typeof catalogPort.validatePaymentInput).toBe("function");
  });

  if (process.env.RUN_DB_INTEGRATION === "true") {
    describe("PostgreSQL persistence and seed idempotency", () => {
      const createdBillerCodes: string[] = [];

      afterAll(async () => {
        if (createdBillerCodes.length > 0) {
          await prisma.biller.deleteMany({
            where: { code: { in: createdBillerCodes } },
          });
        }
      });

      it("runs seedBillerCatalog idempotently without reactivating disabled billers or services", async () => {
        await seedBillerCatalog(prisma);

        const netco = await prisma.biller.findUniqueOrThrow({
          where: { code: "NETCO" },
          include: { services: true },
        });
        const netcoService = netco.services[0];

        try {
          await prisma.biller.update({
            where: { id: netco.id },
            data: { isActive: false },
          });
          await prisma.billerService.update({
            where: { id: netcoService.id },
            data: { isActive: false },
          });

          await seedBillerCatalog(prisma);

          const afterReseedBiller = await prisma.biller.findUniqueOrThrow({
            where: { id: netco.id },
            include: { services: true },
          });
          expect(afterReseedBiller.isActive).toBe(false);
          expect(afterReseedBiller.services[0].isActive).toBe(false);
        } finally {
          await prisma.biller.update({
            where: { id: netco.id },
            data: { isActive: true },
          });
          await prisma.billerService.update({
            where: { id: netcoService.id },
            data: { isActive: true },
          });
        }

        const active = await catalogPort.listActiveBillers();
        const codes = active.map((b) => b.code);

        expect(codes).toEqual(
          expect.arrayContaining(["ELECTROCO", "AQUACO", "TOPUPNET", "NETCO"]),
        );

        const electro = await catalogPort.getServiceConfigByCode(
          "ELECTROCO",
          "ELECTRICITY",
        );
        expect(electro.minAmount).toBe("5.00");
        expect(electro.maxAmount).toBe("10000.00");
        expect(electro.inputFields[0]).toMatchObject({
          field: "meter_number",
          required: true,
        });
      });

      it("maps PostgreSQL P2002 unique violations to ConflictError (409) for duplicate biller/service codes", async () => {
        const dupCode = `DUP_BILLER_${Date.now()}`;
        createdBillerCodes.push(dupCode);

        const firstBiller = Biller.create({
          id: randomUUID(),
          code: dupCode,
          name: "First Biller",
          protocol: "REST_JSON",
          isActive: true,
        });
        await repository.saveBiller(firstBiller);

        const duplicateBiller = Biller.create({
          id: randomUUID(),
          code: dupCode,
          name: "Duplicate Biller",
          protocol: "REST_JSON",
          isActive: true,
        });
        await expect(repository.saveBiller(duplicateBiller)).rejects.toThrow(
          ConflictError,
        );

        const firstService = BillerServiceEntity.create({
          id: randomUUID(),
          billerId: firstBiller.id,
          serviceCode: "ELECTRICITY",
          name: "First Service",
          category: "ELECTRICITY",
          minAmount: "5.00",
          maxAmount: "1000.00",
          inputFields: [],
          isActive: true,
        });
        await repository.saveService(firstService);

        const duplicateService = BillerServiceEntity.create({
          id: randomUUID(),
          billerId: firstBiller.id,
          serviceCode: "ELECTRICITY",
          name: "Duplicate Service",
          category: "ELECTRICITY",
          minAmount: "5.00",
          maxAmount: "1000.00",
          inputFields: [],
          isActive: true,
        });
        await expect(repository.saveService(duplicateService)).rejects.toThrow(
          ConflictError,
        );
      });

      it("persists admin biller/service lifecycle updates and enforces 503 when disabled", async () => {
        const uniqueCode = `TESTGAS_${Date.now()}`;
        createdBillerCodes.push(uniqueCode);

        const actor = { actorId: "int-admin", actorRole: "ADMIN" };
        const createdBiller = await catalogService.createBiller(
          {
            code: uniqueCode,
            name: "Test Gas Co",
            protocol: "REST_JSON",
          },
          actor,
        );

        const createdService = await catalogService.createService(
          createdBiller.id,
          {
            serviceCode: "GAS",
            name: "Gas Bill",
            category: "ELECTRICITY",
            minAmount: "15.50",
            maxAmount: "2500.75",
            inputFields: [
              {
                field: "meter_id",
                type: "regex",
                pattern: "^[0-9]{8}$",
                required: true,
              },
            ],
          },
          actor,
        );

        const validResult = await catalogPort.validatePaymentInput({
          serviceId: createdService.serviceId,
          inputs: { meter_id: "12345678" },
          amount: "100.00",
        });
        expect(validResult.valid).toBe(true);
        expect(validResult.serviceConfig.minAmount).toBe("15.50");
        expect(validResult.serviceConfig.maxAmount).toBe("2500.75");

        await catalogService.setBillerStatus(createdBiller.id, false, actor);

        const activeList = await catalogPort.listActiveBillers();
        expect(activeList.some((b) => b.code === uniqueCode)).toBe(false);

        await expect(
          catalogPort.validatePaymentInput({
            serviceId: createdService.serviceId,
            inputs: { meter_id: "12345678" },
            amount: "100.00",
          }),
        ).rejects.toThrow(ServiceUnavailableError);
      });
    });
  }
});
