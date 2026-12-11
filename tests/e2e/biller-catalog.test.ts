import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { createApp } from "../../src/app";
import { PrismaService } from "../../src/infrastructure/database/prisma.service";
import { seedBillerCatalog } from "../../src/modules/biller-catalog/infrastructure";

describe("Biller Catalog REST API (E2E)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const createdBillerCodes: string[] = [];

  beforeAll(async () => {
    app = await createApp();
    await app.init();
    prisma = app.get(PrismaService);
    await seedBillerCatalog(prisma);
  });

  afterAll(async () => {
    if (createdBillerCodes.length > 0) {
      await prisma.biller.deleteMany({
        where: { code: { in: createdBillerCodes } },
      });
    }
    await app.close();
  });

  it("lists active seeded billers and returns service validation schemas", async () => {
    const listRes = await request(app.getHttpServer()).get("/api/v1/billers");
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body)).toBe(true);

    const codes = (listRes.body as Array<{ code: string }>).map((b) => b.code);
    expect(codes).toEqual(
      expect.arrayContaining(["ELECTROCO", "AQUACO", "TOPUPNET", "NETCO"]),
    );

    const schemaRes = await request(app.getHttpServer()).get(
      "/api/v1/billers/electroco/services/electricity",
    );
    expect(schemaRes.status).toBe(200);
    expect(schemaRes.body).toMatchObject({
      billerCode: "ELECTROCO",
      serviceCode: "ELECTRICITY",
      minAmount: "5.00",
      maxAmount: "10000.00",
    });
    expect(schemaRes.body.inputFields[0]).toMatchObject({
      field: "meter_number",
      pattern: "^[0-9]{10}$",
      required: true,
    });
  });

  it("validates inquiry/payment inputs against service schema and bounds", async () => {
    const schemaRes = await request(app.getHttpServer()).get(
      "/api/v1/billers/electroco/services/electricity",
    );
    const serviceId = schemaRes.body.serviceId as string;

    const validRes = await request(app.getHttpServer())
      .post(`/api/v1/billers/services/${serviceId}/validate`)
      .send({
        inputs: { meter_number: "1234567890" },
        amount: "350.00",
      });

    expect(validRes.status).toBe(200);
    expect(validRes.body.valid).toBe(true);

    const invalidRes = await request(app.getHttpServer())
      .post(`/api/v1/billers/services/${serviceId}/validate`)
      .send({
        inputs: { meter_number: "bad" },
        amount: "2.00",
      });

    expect(invalidRes.status).toBe(200);
    expect(invalidRes.body.valid).toBe(false);
    expect(invalidRes.body.errors).toHaveLength(2);
  });

  it("enforces admin role guard (403) and full admin CRUD + 503 disabled lifecycle", async () => {
    const code = `E2E_BILLER_${Date.now()}`;
    createdBillerCodes.push(code);

    const forbiddenRes = await request(app.getHttpServer())
      .post("/api/v1/admin/billers")
      .set("x-user-role", "CUSTOMER")
      .send({ code, name: "Blocked", protocol: "REST_JSON" });

    expect(forbiddenRes.status).toBe(403);

    const createBillerRes = await request(app.getHttpServer())
      .post("/api/v1/admin/billers")
      .set("x-user-role", "ADMIN")
      .set("x-actor-id", "e2e-admin-1")
      .send({ code, name: "E2E Utility", protocol: "REST_JSON" });

    expect(createBillerRes.status).toBe(201);
    const billerId = createBillerRes.body.id as string;

    const duplicateRes = await request(app.getHttpServer())
      .post("/api/v1/admin/billers")
      .set("x-user-role", "ADMIN")
      .send({ code, name: "Duplicate", protocol: "REST_JSON" });

    expect(duplicateRes.status).toBe(409);

    const patchBillerRes = await request(app.getHttpServer())
      .patch(`/api/v1/admin/billers/${billerId}`)
      .set("x-user-role", "ADMIN")
      .send({ name: "E2E Utility Updated" });

    expect(patchBillerRes.status).toBe(200);
    expect(patchBillerRes.body.name).toBe("E2E Utility Updated");

    const createSvcRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/billers/${billerId}/services`)
      .set("x-user-role", "ADMIN")
      .send({
        serviceCode: "FIBER",
        name: "Fiber Internet",
        category: "INTERNET",
        minAmount: "100.00",
        maxAmount: "3000.00",
        inputFields: [
          {
            field: "account_code",
            type: "regex",
            pattern: "^[A-Z]{2}[0-9]{6}$",
            required: true,
          },
        ],
      });

    expect(createSvcRes.status).toBe(201);
    const serviceId = createSvcRes.body.serviceId as string;

    const patchSvcRes = await request(app.getHttpServer())
      .patch(`/api/v1/admin/services/${serviceId}`)
      .set("x-user-role", "ADMIN")
      .send({ maxAmount: "4000.00" });

    expect(patchSvcRes.status).toBe(200);
    expect(patchSvcRes.body.maxAmount).toBe("4000.00");

    const disableRes = await request(app.getHttpServer())
      .patch(`/api/v1/admin/billers/${billerId}/status`)
      .set("x-user-role", "ADMIN")
      .send({ isActive: false, reason: "Maintenance" });

    expect(disableRes.status).toBe(200);
    expect(disableRes.body.isActive).toBe(false);

    const disabledSchemaRes = await request(app.getHttpServer()).get(
      `/api/v1/billers/${code}/services/FIBER`,
    );
    expect(disabledSchemaRes.status).toBe(503);

    const disabledValidateRes = await request(app.getHttpServer())
      .post(`/api/v1/billers/services/${serviceId}/validate`)
      .send({ inputs: { account_code: "AB123456" }, amount: "200.00" });
    expect(disabledValidateRes.status).toBe(503);
  });

  it("documents all Biller Catalog endpoints in OpenAPI JSON", async () => {
    const docsRes = await request(app.getHttpServer()).get("/api/docs-json");
    expect(docsRes.status).toBe(200);

    const paths = Object.keys(docsRes.body.paths as Record<string, unknown>);
    expect(paths).toEqual(
      expect.arrayContaining([
        "/api/v1/billers",
        "/api/v1/billers/{code}/services/{serviceCode}",
        "/api/v1/billers/services/{serviceId}/validate",
        "/api/v1/admin/billers",
        "/api/v1/admin/billers/{id}",
        "/api/v1/admin/billers/{id}/status",
        "/api/v1/admin/billers/{billerId}/services",
        "/api/v1/admin/services/{id}",
      ]),
    );
  });
});
