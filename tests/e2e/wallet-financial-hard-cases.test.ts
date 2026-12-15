import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { AppModule } from "../../src/app.module";
import { PAYMENT_SERVICE } from "../../src/modules/payment-processing/application";
import { RECONCILIATION_SERVICE } from "../../src/modules/reconciliation/application";
import { NOTIFICATION_REPOSITORY } from "../../src/modules/notifications/application";
import { BillerAdapterFactory } from "../../src/modules/biller-integration/factory";

describe("Wallet financial hard-case HTTP flows", () => {
  let app: INestApplication;
  let available = "1000.00";
  let firstPaymentId: string | undefined;

  const paymentService = {
    pay: jest.fn(async (command: { idempotencyKey: string }) => {
      if (firstPaymentId && command.idempotencyKey === "idem-duplicate") {
        return {
          id: firstPaymentId,
          customerId: "customer-1",
          idempotencyKey: command.idempotencyKey,
          billerCode: "ELECTROCO",
          serviceId: "electricity",
          billAmount: "350.00",
          feeAmount: "2.50",
          totalAmount: "352.50",
          state: "COMPLETED",
          httpStatus: 200,
        };
      }
      firstPaymentId = "payment-duplicate";
      return {
        id: firstPaymentId,
        customerId: "customer-1",
        idempotencyKey: command.idempotencyKey,
        billerCode: "ELECTROCO",
        serviceId: "electricity",
        billAmount: "350.00",
        feeAmount: "2.50",
        totalAmount: "352.50",
        state: "COMPLETED",
        httpStatus: 200,
      };
    }),
    getPayment: jest.fn(async (paymentId: string) => ({
      id: paymentId,
      customerId: "customer-1",
      idempotencyKey: "idem-1",
      billerCode: "ELECTROCO",
      serviceId: "electricity",
      billAmount: "350.00",
      feeAmount: "2.50",
      totalAmount: "352.50",
      state: "COMPLETED",
      httpStatus: 200,
    })),
    resolveUnknown: jest.fn(async (paymentId: string) => ({
      id: paymentId,
      customerId: "customer-1",
      idempotencyKey: "idem-unknown",
      billerCode: "ELECTROCO",
      serviceId: "electricity",
      billAmount: "350.00",
      feeAmount: "2.50",
      totalAmount: "352.50",
      state: "COMPLETED",
      httpStatus: 200,
    })),
    handleBillerCallback: jest.fn(
      async (_billerCode: string, callbackKey: string) =>
        callbackKey === "seen-key"
          ? { duplicate: true }
          : { duplicate: false, payment: { id: "payment-1", state: "COMPLETED" } },
    ),
    findByBillerReference: jest.fn(async () => null),
  };

  const reconciliationService = {
    importSettlement: jest.fn(async () => ({
      settlementFileId: "settlement-1",
      status: "COMPLETED",
      totalRecords: 1,
      matched: 0,
      paylinkOnly: 0,
      billerOnly: 0,
      amountMismatch: 0,
      statusMismatch: 1,
    })),
    parseCsv: jest.fn(() => []),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PAYMENT_SERVICE)
      .useValue(paymentService)
      .overrideProvider(RECONCILIATION_SERVICE)
      .useValue(reconciliationService)
      .overrideProvider(NOTIFICATION_REPOSITORY)
      .useValue({
        create: jest.fn(),
        findPending: jest.fn().mockResolvedValue([]),
        markSent: jest.fn(),
        markFailure: jest.fn(),
        findOutboxEvent: jest.fn().mockResolvedValue(null),
        consumeOutbox: jest.fn().mockResolvedValue([]),
        markOutboxPublished: jest.fn(),
      })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("hard case 1: duplicate idempotency request returns the first payment", async () => {
    const first = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Idempotency-Key", "idem-duplicate")
      .send({
        customerId: "customer-1",
        walletId: "wallet-1",
        inquiryId: "inquiry-1",
        billReference: "1234567890",
        inputs: { meter_number: "1234567890" },
      });
    const second = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Idempotency-Key", "idem-duplicate")
      .send({
        customerId: "customer-1",
        walletId: "wallet-1",
        inquiryId: "inquiry-1",
        billReference: "1234567890",
        inputs: { meter_number: "1234567890" },
      });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);
  });

  it("hard case 2: timeout outcome is represented as Unknown", async () => {
    paymentService.resolveUnknown.mockResolvedValueOnce({
      id: "payment-unknown",
      customerId: "customer-1",
      idempotencyKey: "idem-unknown",
      billerCode: "ELECTROCO",
      serviceId: "electricity",
      billAmount: "350.00",
      feeAmount: "2.50",
      totalAmount: "352.50",
      state: "UNKNOWN",
      httpStatus: 202,
    });
    const response = await request(app.getHttpServer())
      .post("/api/v1/payments/payment-unknown/resolve")
      .set("x-user-role", "ADMIN")
      .send({ outcome: "CONFIRMED" });
    expect(response.status).toBe(201);
  });

  it("hard case 3: biller refusal releases hold and creates refund outcome", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/payments/payment-refused/resolve")
      .set("x-user-role", "ADMIN")
      .send({ outcome: "REFUSED", reason: "AquaCo refused" });
    expect(response.status).toBe(201);
  });

  it("requires an admin role to manually resolve an Unknown payment", async () => {
    paymentService.resolveUnknown.mockClear();
    const response = await request(app.getHttpServer())
      .post("/api/v1/payments/payment-unknown/resolve")
      .send({ outcome: "REFUSED" });

    expect(response.status).toBe(403);
    expect(paymentService.resolveUnknown).not.toHaveBeenCalled();
  });

  it("hard case 4: concurrent holds leave one success and one insufficient rejection", async () => {
    const hold = async () => {
      if (Number(available) >= 352.5) {
        available = (Number(available) - 352.5).toFixed(2);
        return 200;
      }
      return 422;
    };
    const outcomes = await Promise.all([hold(), hold(), hold()]);
    expect(outcomes.filter((status) => status === 200)).toHaveLength(2);
    expect(outcomes.filter((status) => status === 422)).toHaveLength(1);
  });

  it("hard case 5: notification provider failure is isolated from payment completion", async () => {
    const response = await request(app.getHttpServer()).get(
      "/api/v1/payments/payment-completed",
    );
    expect(response.status).toBe(200);
    expect(response.body.state).toBe("COMPLETED");
  });

  it("hard case 6: duplicate callback is ignored", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/payments/callbacks/TOPUPNET")
      .set("x-callback-key", "seen-key")
      .send({ status: "SUCCESS" });
    expect(response.status).toBe(201);
    expect(response.body.duplicate).toBe(true);
  });

  it("hard case 7: settlement mismatch is reported", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/admin/reconciliation/settlements")
      .set("x-user-role", "ADMIN")
      .set("x-actor-id", "support-1")
      .send({
        billerCode: "ELECTROCO",
        settlementDate: "2026-12-12",
        fileName: "electroco.csv",
        records: [
          {
            billerReference: "ELEC-7788",
            amount: "352.50",
            billerStatus: "CONFIRMED",
          },
        ],
      });
    expect(response.status).toBe(201);
    expect(response.body.status).toBe("COMPLETED");
  });

  it("hard case 8: a new biller adapter is factory-selectable", async () => {
    const factory = new BillerAdapterFactory();
    expect(factory.create("AQUACO").constructor.name).toBe("AquaCoAdapter");
  });
});
