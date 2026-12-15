import { DomainExceptionFilter } from "../../../src/infrastructure/http/domain-exception.filter";
import { PaymentController } from "../../../src/modules/payment-processing/api/payment.controller";
import { PAYMENT_SERVICE } from "../../../src/modules/payment-processing/application";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

describe("Payment manual resolution authorization", () => {
  let app: INestApplication;
  const payments = {
    resolveUnknown: jest.fn().mockResolvedValue({
      id: "payment-1",
      state: "COMPLETED",
      httpStatus: 200,
    }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PaymentController],
      providers: [{ provide: PAYMENT_SERVICE, useValue: payments }],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => payments.resolveUnknown.mockClear());

  it("rejects manual resolution without an admin role", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/payments/payment-1/resolve")
      .send({ outcome: "REFUSED" });

    expect(response.status).toBe(403);
    expect(payments.resolveUnknown).not.toHaveBeenCalled();
  });

  it("allows a local admin and delegates the resolution", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/payments/payment-1/resolve")
      .set("x-user-role", "ADMIN")
      .send({ outcome: "CONFIRMED", billerReference: "TOPUP-1" });

    expect(response.status).toBe(201);
    expect(payments.resolveUnknown).toHaveBeenCalledWith(
      "payment-1",
      "CONFIRMED",
      "TOPUP-1",
      undefined,
    );
  });
});
