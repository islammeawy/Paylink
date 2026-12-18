import "reflect-metadata";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { ValidationPipe } from "@nestjs/common";
import { InquiryController } from "../../src/modules/payment-processing/api/inquiry.controller";
import { PAYMENT_SERVICE } from "../../src/modules/payment-processing/application/payment.port";
import { NotificationController } from "../../src/modules/notifications/api/notification.controller";
import { NOTIFICATION_SERVICE } from "../../src/modules/notifications/application/notification.port";
import { DomainExceptionFilter } from "../../src/infrastructure/http/domain-exception.filter";
import { NotFoundError } from "../../src/shared/errors";

describe("Inquiries & Notifications REST API (E2E)", () => {
  let app: INestApplication;

  const paymentService = {
    createInquiry: jest.fn(async (cmd) => ({
      id: "inq-e2e-1",
      customerId: cmd.customerId,
      billerCode: cmd.billerCode,
      serviceId: "svc-elec-1",
      serviceCode: cmd.serviceCode,
      billReference: cmd.billReference,
      billAmount: cmd.amount ?? "150.00",
      feeAmount: "2.50",
      totalAmount: "152.50",
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
    })),
    getInquiry: jest.fn(async (id: string) => {
      if (id === "missing") {
        throw new NotFoundError("Bill inquiry not found", "BILL_INQUIRY_NOT_FOUND");
      }
      return {
        id,
        customerId: "cust-1",
        billerCode: "ELECTROCO",
        serviceId: "svc-elec-1",
        serviceCode: "ELECTRICITY",
        billReference: "1234567890",
        billAmount: "150.00",
        feeAmount: "2.50",
        totalAmount: "152.50",
        expiresAt: new Date(Date.now() + 900_000).toISOString(),
      };
    }),
  };

  const notificationService = {
    listNotifications: jest.fn(async () => [
      {
        notificationId: "notif-1",
        paymentId: "pay-1",
        channel: "SMS",
        recipient: "cust-1",
        template: "PAYMENT_COMPLETED",
        variables: { amount: "152.50" },
        attempts: 1,
        status: "SENT",
      },
    ]),
    getNotification: jest.fn(async (id: string) => {
      if (id === "missing") {
        throw new NotFoundError("Notification not found", "NOTIFICATION_NOT_FOUND");
      }
      return {
        notificationId: id,
        paymentId: "pay-1",
        channel: "SMS",
        recipient: "cust-1",
        template: "PAYMENT_COMPLETED",
        variables: { amount: "152.50" },
        attempts: 1,
        status: "SENT",
      };
    }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [InquiryController, NotificationController],
      providers: [
        { provide: PAYMENT_SERVICE, useValue: paymentService },
        { provide: NOTIFICATION_SERVICE, useValue: notificationService },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("POST /api/v1/inquiries creates an inquiry and GET /api/v1/inquiries/:id retrieves it", async () => {
    const created = await request(app.getHttpServer())
      .post("/api/v1/inquiries")
      .send({
        customerId: "cust-1",
        billerCode: "ELECTROCO",
        serviceCode: "ELECTRICITY",
        billReference: "1234567890",
        inputs: { meter_number: "1234567890" },
      })
      .expect(201);

    expect(created.body.id).toBe("inq-e2e-1");
    expect(created.body.totalAmount).toBe("152.50");

    const fetched = await request(app.getHttpServer())
      .get("/api/v1/inquiries/inq-e2e-1")
      .expect(200);
    expect(fetched.body.id).toBe("inq-e2e-1");

    await request(app.getHttpServer())
      .get("/api/v1/inquiries/missing")
      .expect(404);
  });

  it("GET /api/v1/notifications lists logs and GET /api/v1/notifications/:id returns one", async () => {
    const list = await request(app.getHttpServer())
      .get("/api/v1/notifications")
      .expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].notificationId).toBe("notif-1");

    const one = await request(app.getHttpServer())
      .get("/api/v1/notifications/notif-1")
      .expect(200);
    expect(one.body.status).toBe("SENT");

    await request(app.getHttpServer())
      .get("/api/v1/notifications/missing")
      .expect(404);
  });
});
