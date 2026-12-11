import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { createApp } from "../../src/app";
import { PrismaService } from "../../src/infrastructure/database/prisma.service";
import { seedBillerCatalog } from "../../src/modules/biller-catalog/infrastructure";
import { seedFeesAndCommissions } from "../../src/modules/fees-commissions/infrastructure";

describe("Fees & Commissions Admin REST API (E2E)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const createdPromotionIds: string[] = [];

  beforeAll(async () => {
    app = await createApp();
    await app.init();
    prisma = app.get(PrismaService);
    await seedBillerCatalog(prisma);
    await seedFeesAndCommissions(prisma);
  });

  afterAll(async () => {
    if (createdPromotionIds.length > 0) {
      await prisma.promotion.deleteMany({
        where: { id: { in: createdPromotionIds } },
      });
    }
    await app.close();
  });

  it("enforces AdminRoleGuard (403) and lists active fee configs and promotions", async () => {
    const forbiddenRes = await request(app.getHttpServer())
      .get("/api/v1/admin/fees")
      .set("x-user-role", "CUSTOMER");
    expect(forbiddenRes.status).toBe(403);

    const feesRes = await request(app.getHttpServer())
      .get("/api/v1/admin/fees")
      .set("x-user-role", "ADMIN");
    expect(feesRes.status).toBe(200);
    expect(Array.isArray(feesRes.body)).toBe(true);
    expect(feesRes.body.length).toBeGreaterThanOrEqual(4);

    const promosRes = await request(app.getHttpServer())
      .get("/api/v1/admin/promotions")
      .set("x-user-role", "ADMIN");
    expect(promosRes.status).toBe(200);
    expect(Array.isArray(promosRes.body)).toBe(true);
  });

  it("updates service fee at runtime and rejects negative fees with HTTP 422", async () => {
    const electro = await prisma.biller.findUniqueOrThrow({
      where: { code: "ELECTROCO" },
      include: { services: true },
    });
    const serviceId = electro.services[0].id;

    const negativeRes = await request(app.getHttpServer())
      .put(`/api/v1/admin/fees/${serviceId}`)
      .set("x-user-role", "ADMIN")
      .send({ strategyType: "FIXED", fixedFee: "-2.50" });

    expect(negativeRes.status).toBe(422);
    expect(negativeRes.body.errorCode).toBe("NEGATIVE_FEE_CONFIG");

    const updateRes = await request(app.getHttpServer())
      .put(`/api/v1/admin/fees/${serviceId}`)
      .set("x-user-role", "ADMIN")
      .set("x-actor-id", "e2e-admin")
      .send({
        strategyType: "FIXED",
        fixedFee: "3.00",
        reason: "Temporary tariff adjustment",
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.fixedFee).toBe("3.00");

    // Restore canonical 2.50 EGP
    const restoreRes = await request(app.getHttpServer())
      .put(`/api/v1/admin/fees/${serviceId}`)
      .set("x-user-role", "ADMIN")
      .send({ strategyType: "FIXED", fixedFee: "2.50" });
    expect(restoreRes.status).toBe(200);
  });

  it("validates promotion date range (422) and enforces single active promotion (409)", async () => {
    const electro = await prisma.biller.findUniqueOrThrow({
      where: { code: "ELECTROCO" },
    });
    const aqua = await prisma.biller.findUniqueOrThrow({
      where: { code: "AQUACO" },
    });

    const badWindowRes = await request(app.getHttpServer())
      .put("/api/v1/admin/promotions")
      .set("x-user-role", "ADMIN")
      .send({
        billerId: electro.id,
        startDate: "2027-05-10T00:00:00.000Z",
        endDate: "2027-05-10T00:00:00.000Z",
      });
    expect(badWindowRes.status).toBe(422);

    const createPromoRes = await request(app.getHttpServer())
      .put("/api/v1/admin/promotions")
      .set("x-user-role", "ADMIN")
      .send({
        billerId: electro.id,
        startDate: "2027-05-01T00:00:00.000Z",
        endDate: "2027-05-31T23:59:59.000Z",
        isActive: true,
        reason: "May Promo",
      });
    expect(createPromoRes.status).toBe(200);
    createdPromotionIds.push(createPromoRes.body.id as string);

    const overlapRes = await request(app.getHttpServer())
      .put("/api/v1/admin/promotions")
      .set("x-user-role", "ADMIN")
      .send({
        billerId: aqua.id,
        startDate: "2027-05-15T00:00:00.000Z",
        endDate: "2027-06-05T00:00:00.000Z",
        isActive: true,
      });
    expect(overlapRes.status).toBe(409);
  });

  it("documents Fees & Commissions admin endpoints in OpenAPI JSON", async () => {
    const docsRes = await request(app.getHttpServer()).get("/api/docs-json");
    expect(docsRes.status).toBe(200);

    const paths = Object.keys(docsRes.body.paths as Record<string, unknown>);
    expect(paths).toEqual(
      expect.arrayContaining([
        "/api/v1/admin/fees",
        "/api/v1/admin/fees/{serviceId}",
        "/api/v1/admin/promotions",
      ]),
    );
  });
});
