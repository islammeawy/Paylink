import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { createApp } from "../../src/app";
import { PrismaService } from "../../src/infrastructure/database/prisma.service";
import {
  FRAUD_CHECKER,
  type FraudChecker,
} from "../../src/modules/fraud-checks/application";
import { seedFraudChecksConfig } from "../../src/modules/fraud-checks/infrastructure";

describe("Fraud Checks Admin/Support REST API (E2E)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fraudChecker: FraudChecker;
  const e2eCustomerId = "e2e-fraud-cust";
  const createdBlockIds: string[] = [];

  beforeAll(async () => {
    app = await createApp();
    await app.init();
    prisma = app.get(PrismaService);
    fraudChecker = app.get<FraudChecker>(FRAUD_CHECKER);
    await seedFraudChecksConfig(prisma);
  });

  afterAll(async () => {
    if (createdBlockIds.length > 0) {
      await prisma.fraudBlock.deleteMany({
        where: { id: { in: createdBlockIds } },
      });
    }
    await prisma.velocityAttempt.deleteMany({
      where: { customerId: e2eCustomerId },
    });
    // Restore default limits
    await request(app.getHttpServer())
      .put("/api/v1/admin/fraud/limits")
      .set("x-user-role", "ADMIN")
      .send({
        basicDailyLimit: "5000.00",
        verifiedDailyLimit: "30000.00",
        minPaymentAmount: "5.00",
        maxPaymentAmount: "10000.00",
        velocityMaxAttempts: 5,
        velocityWindowSeconds: 60,
        velocityBlockMinutes: 10,
      });
    await app.close();
  });

  it("enforces AdminRoleGuard (403) and reads seeded fraud limits", async () => {
    const forbiddenRes = await request(app.getHttpServer())
      .get("/api/v1/admin/fraud/limits")
      .set("x-user-role", "CUSTOMER");
    expect(forbiddenRes.status).toBe(403);

    const limitsRes = await request(app.getHttpServer())
      .get("/api/v1/admin/fraud/limits")
      .set("x-user-role", "ADMIN");

    expect(limitsRes.status).toBe(200);
    expect(limitsRes.body).toEqual({
      basicDailyLimit: "5000.00",
      verifiedDailyLimit: "30000.00",
      minPaymentAmount: "5.00",
      maxPaymentAmount: "10000.00",
      velocityMaxAttempts: 5,
      velocityWindowSeconds: 60,
      velocityBlockMinutes: 10,
    });
  });

  it("rejects invalid/negative fraud limits with HTTP 422 and applies valid runtime updates", async () => {
    const negativeRes = await request(app.getHttpServer())
      .put("/api/v1/admin/fraud/limits")
      .set("x-user-role", "ADMIN")
      .send({ basicDailyLimit: "-500.00" });
    expect(negativeRes.status).toBe(422);
    expect(negativeRes.body.errorCode).toBe("INVALID_FRAUD_LIMITS");

    const invertedRes = await request(app.getHttpServer())
      .put("/api/v1/admin/fraud/limits")
      .set("x-user-role", "ADMIN")
      .send({ minPaymentAmount: "500.00", maxPaymentAmount: "100.00" });
    expect(invertedRes.status).toBe(422);

    const negativeVelocityRes = await request(app.getHttpServer())
      .put("/api/v1/admin/fraud/limits")
      .set("x-user-role", "ADMIN")
      .send({ velocityMaxAttempts: 0 });
    expect(negativeVelocityRes.status).toBe(422);

    const updateRes = await request(app.getHttpServer())
      .put("/api/v1/admin/fraud/limits")
      .set("x-user-role", "ADMIN")
      .set("x-actor-id", "e2e-admin")
      .send({
        basicDailyLimit: "6500.00",
        reason: "Temporary holiday cap increase",
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.basicDailyLimit).toBe("6500.00");

    const evalRes = await fraudChecker.evaluate({
      customerId: e2eCustomerId,
      userTier: "BASIC",
      billAmount: "1000.00",
      dailyUsedAmount: "5000.00",
    });
    expect(evalRes.allowed).toBe(true);
    expect(evalRes.remainingDailyLimit).toBe("500.00");
  });

  it("blocks and unblocks customer accounts and handles missing block IDs with HTTP 404", async () => {
    const createRes = await request(app.getHttpServer())
      .post("/api/v1/admin/fraud/blocks")
      .set("x-user-role", "ADMIN")
      .set("x-actor-id", "e2e-support")
      .send({
        customerId: e2eCustomerId,
        reason: "Chargeback alert verification",
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.isActive).toBe(true);
    expect(createRes.body.blockType).toBe("MANUAL");
    const blockId = createRes.body.id as string;
    createdBlockIds.push(blockId);

    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/admin/fraud/blocks?customerId=${e2eCustomerId}&activeOnly=true`)
      .set("x-user-role", "ADMIN");
    expect(listRes.status).toBe(200);
    expect(listRes.body.some((b: { id: string }) => b.id === blockId)).toBe(true);

    const statusDuringBlock = await fraudChecker.isAccountBlocked(e2eCustomerId);
    expect(statusDuringBlock.isBlocked).toBe(true);

    const unblockRes = await request(app.getHttpServer())
      .delete(`/api/v1/admin/fraud/blocks/${blockId}?reason=Verified`)
      .set("x-user-role", "ADMIN");
    expect(unblockRes.status).toBe(200);
    expect(unblockRes.body.isActive).toBe(false);

    const statusAfterUnblock = await fraudChecker.isAccountBlocked(e2eCustomerId);
    expect(statusAfterUnblock.isBlocked).toBe(false);

    const notFoundRes = await request(app.getHttpServer())
      .delete("/api/v1/admin/fraud/blocks/non-existent-block-id")
      .set("x-user-role", "ADMIN");
    expect(notFoundRes.status).toBe(404);
  });
});
