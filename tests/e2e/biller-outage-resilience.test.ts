import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { AppModule } from "../../src/app.module";
import { WALLET_SERVICE } from "../../src/modules/accounts-wallet/application";
import { BILLER_CATALOG_SERVICE } from "../../src/modules/biller-catalog/application";
import { FEE_CALCULATOR } from "../../src/modules/fees-commissions/application";
import { FRAUD_CHECKER } from "../../src/modules/fraud-checks/application";
import {
  NOTIFICATION_REPOSITORY,
  type NotificationRepositoryPort,
} from "../../src/modules/notifications/application";
import { PAYMENT_REPOSITORY } from "../../src/modules/payment-processing/application";
import { PaymentState } from "../../src/modules/payment-processing/domain";
import type { PaymentRecordDto } from "../../src/modules/payment-processing/application/payment.repository.port";
import {
  RECONCILIATION_REPOSITORY,
  RECONCILIATION_SERVICE,
} from "../../src/modules/reconciliation/application";

describe("Biller Outage Resilience (E2E)", () => {
  let app: INestApplication;
  const originalFetch = global.fetch;

  const payments = new Map<string, PaymentRecordDto>();
  const idempotency = new Map<
    string,
    { requestHash: string; status: string; paymentId?: string; responsePayload?: unknown }
  >();
  let sequence = 0;

  let availableBalance = 1000;
  let heldBalance = 0;

  const walletService = {
    findAccount: jest.fn(async (accountId: string) => ({
      id: accountId,
      phoneNumber: "01000000000",
      fullName: "Resilience Customer",
      verificationTier: "BASIC" as const,
      role: "CUSTOMER" as const,
      status: "ACTIVE" as const,
    })),
    hold: jest.fn(async (cmd: { walletId: string; amount: string }) => {
      const value = Number(cmd.amount);
      availableBalance -= value;
      heldBalance += value;
      return {
        walletId: cmd.walletId,
        availableBalance: availableBalance.toFixed(2),
        heldBalance: heldBalance.toFixed(2),
        journalId: "j-hold",
      };
    }),
    capture: jest.fn(async (cmd: { walletId: string; totalAmount: string }) => {
      const value = Number(cmd.totalAmount);
      heldBalance -= value;
      return {
        walletId: cmd.walletId,
        availableBalance: availableBalance.toFixed(2),
        heldBalance: heldBalance.toFixed(2),
        journalId: "j-capture",
      };
    }),
    release: jest.fn(async (cmd: { walletId: string; amount: string }) => {
      const value = Number(cmd.amount);
      heldBalance -= value;
      availableBalance += value;
      return {
        walletId: cmd.walletId,
        availableBalance: availableBalance.toFixed(2),
        heldBalance: heldBalance.toFixed(2),
        journalId: "j-release",
      };
    }),
    getBalance: jest.fn(async () => ({
      walletId: "wallet-resilience",
      availableBalance: availableBalance.toFixed(2),
      heldBalance: heldBalance.toFixed(2),
      currency: "EGP",
    })),
  };

  const getMockServiceConfig = (serviceId: string) => {
    if (serviceId === "svc-electro") {
      return {
        billerId: "biller-electro",
        billerCode: "ELECTROCO",
        billerName: "ElectroCo",
        protocol: "REST_JSON",
        isBillerActive: true,
        serviceId: "svc-electro",
        serviceCode: "ELECTRICITY",
        serviceName: "Electricity Bill",
        category: "ELECTRICITY",
        minAmount: "5.00",
        maxAmount: "10000.00",
        inputFields: [{ field: "meter_number", type: "regex", pattern: "^[0-9]{10}$", required: true }],
        isServiceActive: true,
      };
    }
    return {
      billerId: "biller-aqua",
      billerCode: "AQUACO",
      billerName: "AquaCo",
      protocol: "SOAP_XML",
      isBillerActive: true,
      serviceId: "svc-aqua",
      serviceCode: "WATER",
      serviceName: "Water Bill",
      category: "WATER",
      minAmount: "5.00",
      maxAmount: "10000.00",
      inputFields: [{ field: "account_number", type: "regex", pattern: "^[0-9]{8,12}$", required: true }],
      isServiceActive: true,
    };
  };

  const billerCatalogService = {
    listActiveBillers: jest.fn(async () => []),
    getServiceConfig: jest.fn(async (serviceId: string) => getMockServiceConfig(serviceId)),
    getServiceConfigByCode: jest.fn(),
    validatePaymentInput: jest.fn(async (cmd: { serviceId?: string }) => ({
      valid: true,
      serviceConfig: getMockServiceConfig(cmd.serviceId ?? "svc-electro"),
    })),
  };

  const feeCalculator = {
    calculateFee: jest.fn(async (cmd: { billAmount: string }) => ({
      billAmount: cmd.billAmount,
      feeAmount: "2.50",
      totalAmount: (Number(cmd.billAmount) + 2.5).toFixed(2),
      strategyType: "FIXED" as const,
      promotionApplied: false,
      roundingMode: "HALF_UP" as const,
    })),
    calculateAgentCommission: jest.fn(),
  };

  const fraudChecker = {
    evaluate: jest.fn(async () => ({
      allowed: true,
      remainingDailyLimit: "4900.00",
    })),
    isAccountBlocked: jest.fn(async () => ({
      customerId: "cust-resilience",
      isBlocked: false,
    })),
  };

  const paymentRepository = {
    claimBillerCallback: jest.fn(async () => true),
    getUnknownRetryDelays: jest.fn(async () => [1, 5, 15]),
    updateUnknownRetryDelays: jest.fn(async (delays: number[]) => delays),
    lockBillInquiry: jest.fn(async (inquiryId: string) => {
      const isElectro = inquiryId.includes("electro");
      return {
        id: inquiryId,
        customerId: "cust-resilience",
        serviceId: isElectro ? "svc-electro" : "svc-aqua",
        billReference: isElectro ? "1234567890" : "12345678",
        billAmount: "100.00",
        feeAmount: "2.50",
        totalAmount: "102.50",
        expiresAt: new Date("2028-01-01T00:00:00.000Z"),
      };
    }),
    getDailyUsedAmount: jest.fn(async () => "0.00"),
    acquireIdempotency: jest.fn(async (_cid: string, key: string, hash: string) => {
      const existing = idempotency.get(key);
      if (existing) {
        return {
          kind: "REPLAY" as const,
          requestHash: existing.requestHash,
          paymentId: existing.paymentId,
          responsePayload: existing.responsePayload,
        };
      }
      idempotency.set(key, { requestHash: hash, status: "PROCESSING" });
      return { kind: "ACQUIRED" as const };
    }),
    createPayment: jest.fn(async (input: Omit<PaymentRecordDto, "id">) => {
      sequence += 1;
      const record: PaymentRecordDto = {
        ...input,
        id: `pay-res-${sequence}`,
      };
      payments.set(record.id, record);
      return { id: record.id };
    }),
    findPayment: jest.fn(async (id: string) => payments.get(id) ?? null),
    findPaymentByIdempotency: jest.fn(async () => null),
    findByBillerReference: jest.fn(async () => null),
    transitionPayment: jest.fn(
      async (
        paymentId: string,
        nextState: PaymentState,
        _cause: string,
        _actorId: string,
        billerReference?: string,
        failureReason?: string,
      ) => {
        const current = payments.get(paymentId)!;
        const updated: PaymentRecordDto = {
          ...current,
          state: nextState,
          ...(billerReference ? { billerReference } : {}),
          ...(failureReason ? { failureReason } : {}),
        };
        payments.set(paymentId, updated);
      },
    ),
    storeIdempotencyResponse: jest.fn(
      async (
        _cid: string,
        key: string,
        paymentId: string,
        status: string,
        payload: unknown,
      ) => {
        idempotency.set(key, {
          requestHash: "hash",
          status,
          paymentId,
          responsePayload: payload,
        });
      },
    ),
    releaseProcessingIdempotency: jest.fn(async () => undefined),
    scheduleUnknownRetries: jest.fn(async () => undefined),
    listDueUnknownRetries: jest.fn(async () => []),
    completeRetryAttempt: jest.fn(async () => undefined),
    exhaustPendingRetries: jest.fn(async () => undefined),
    listPaymentHistory: jest.fn(async () => []),
  };

  const notificationRepository: NotificationRepositoryPort = {
    listPendingPaymentEvents: jest.fn(async () => []),
    markPaymentEventPublished: jest.fn(async () => undefined),
    prepareNotification: jest.fn(async () => true),
    claimDueNotifications: jest.fn(async () => []),
    finishNotification: jest.fn(async () => undefined),
  };

  const reconciliationService = {
    importSettlement: jest.fn(),
    parseCsv: jest.fn(() => []),
  };

  const reconciliationRepository = {
    importFile: jest.fn(),
    recordObservedEvent: jest.fn(async () => true),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(WALLET_SERVICE)
      .useValue(walletService)
      .overrideProvider(BILLER_CATALOG_SERVICE)
      .useValue(billerCatalogService)
      .overrideProvider(FEE_CALCULATOR)
      .useValue(feeCalculator)
      .overrideProvider(FRAUD_CHECKER)
      .useValue(fraudChecker)
      .overrideProvider(PAYMENT_REPOSITORY)
      .useValue(paymentRepository)
      .overrideProvider(NOTIFICATION_REPOSITORY)
      .useValue(notificationRepository)
      .overrideProvider(RECONCILIATION_REPOSITORY)
      .useValue(reconciliationRepository)
      .overrideProvider(RECONCILIATION_SERVICE)
      .useValue(reconciliationService)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    await app.close();
  });

  it("isolates an ElectroCo 503 outage and completes AquaCo payments normally", async () => {
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("4001") || url.toLowerCase().includes("electroco")) {
        return {
          status: 503,
          json: async () => ({ message: "ElectroCo downstream outage" }),
          text: async () => "Service Unavailable",
        } as Response;
      }
      return {
        status: 200,
        text: async () =>
          "<Payment><Status>CONFIRMED</Status><BillerReference>AQUA-RES-1</BillerReference></Payment>",
      } as Response;
    });

    const electroRes = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Idempotency-Key", "idem-outage-electro-1")
      .send({
        customerId: "cust-resilience",
        walletId: "wallet-resilience",
        inquiryId: "inq-electro-1",
        billReference: "1234567890",
        inputs: { meter_number: "1234567890" },
      });

    expect([200, 201]).toContain(electroRes.status);
    expect(electroRes.body.state).toBe(PaymentState.UNKNOWN);
    expect(heldBalance).toBe(102.5);
    expect(availableBalance).toBe(897.5);

    const aquaRes = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Idempotency-Key", "idem-outage-aqua-1")
      .send({
        customerId: "cust-resilience",
        walletId: "wallet-resilience",
        inquiryId: "inq-aqua-1",
        billReference: "12345678",
        inputs: { account_number: "12345678" },
      });

    expect([200, 201]).toContain(aquaRes.status);
    expect(aquaRes.body.state).toBe(PaymentState.COMPLETED);
    expect(heldBalance).toBe(102.5);
    expect(availableBalance).toBe(795);
  });
});
