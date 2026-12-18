import { NotFoundError, ValidationError } from "../../../src/shared/errors";
import { PaymentServiceImpl } from "../../../src/modules/payment-processing/application/payment.service";
import type { PaymentRepositoryPort } from "../../../src/modules/payment-processing/application/payment.repository.port";
import type { WalletService } from "../../../src/modules/accounts-wallet/application/wallet.port";
import type { BillerCatalogService } from "../../../src/modules/biller-catalog/application/biller-catalog.port";
import type { FeeCalculator } from "../../../src/modules/fees-commissions/application/fee-calculator.port";
import type { FraudChecker } from "../../../src/modules/fraud-checks/application/fraud-checker.port";
import type { BillerAdapterPort } from "../../../src/modules/biller-integration/ports";
import type { PaymentEventPublisherPort } from "../../../src/modules/payment-processing/application/payment-event-publisher.port";

describe("PaymentServiceImpl inquiries", () => {
  const serviceConfig = {
    billerId: "biller-1",
    billerCode: "ELECTROCO",
    billerName: "ElectroCo",
    protocol: "REST_JSON",
    isBillerActive: true,
    serviceId: "svc-1",
    serviceCode: "ELECTRICITY",
    serviceName: "Electricity Bill",
    category: "ELECTRICITY" as const,
    minAmount: "5.00",
    maxAmount: "10000.00",
    inputFields: [{ field: "meter_number", type: "regex", pattern: "^[0-9]{10}$", required: true }],
    isServiceActive: true,
  };

  function makeService() {
    const payments = {
      createBillInquiry: jest.fn(async (rec) => ({
        id: "inq-created-1",
        ...rec,
      })),
      findBillInquiry: jest.fn(),
    } as unknown as jest.Mocked<PaymentRepositoryPort>;

    const wallet = {
      findAccount: jest.fn(async (id: string) => ({
        id,
        role: "CUSTOMER",
        tier: "BASIC",
        fullName: "Test User",
        phoneNumber: "01000000000",
        status: "ACTIVE",
        walletId: "wal-1",
      })),
    } as unknown as jest.Mocked<WalletService>;

    const catalog = {
      getServiceConfigByCode: jest.fn(async () => serviceConfig),
      getServiceConfig: jest.fn(async () => serviceConfig),
      validatePaymentInput: jest.fn(async () => ({ valid: true, serviceConfig })),
    } as unknown as jest.Mocked<BillerCatalogService>;

    const fees = {
      calculateFee: jest.fn(async ({ billAmount }) => ({
        billerId: "biller-1",
        serviceId: "svc-1",
        billAmount,
        feeAmount: "2.50",
        totalAmount: (Number(billAmount) + 2.5).toFixed(2),
        promotionApplied: false,
      })),
    } as unknown as jest.Mocked<FeeCalculator>;

    const fraud = {} as FraudChecker;
    const biller = {
      inquire: jest.fn(async () => ({
        billReference: "1234567890",
        billAmount: "150.00",
        billerStatus: "DUE" as const,
      })),
    } as unknown as jest.Mocked<BillerAdapterPort>;
    const publisher = {} as PaymentEventPublisherPort;

    const svc = new PaymentServiceImpl(
      payments,
      wallet,
      catalog,
      fees,
      fraud,
      biller,
      publisher,
    );

    return { svc, payments, catalog, biller };
  }

  it("creates and persists a bill inquiry with calculated fees", async () => {
    const { svc, payments } = makeService();

    const result = await svc.createInquiry({
      customerId: "cust-1",
      billerCode: "ELECTROCO",
      serviceCode: "ELECTRICITY",
      billReference: "1234567890",
      inputs: { meter_number: "1234567890" },
    });

    expect(result.id).toBe("inq-created-1");
    expect(result.billAmount).toBe("150.00");
    expect(result.feeAmount).toBe("2.50");
    expect(result.totalAmount).toBe("152.50");
    expect(payments.createBillInquiry).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid inputs before calling biller.inquire", async () => {
    const { svc, catalog, biller } = makeService();
    catalog.validatePaymentInput.mockResolvedValueOnce({
      valid: false,
      serviceConfig,
      errors: [{ field: "meter_number", message: "Invalid format" }],
    });

    await expect(
      svc.createInquiry({
        customerId: "cust-1",
        billerCode: "ELECTROCO",
        serviceCode: "ELECTRICITY",
        billReference: "bad",
        inputs: { meter_number: "bad" },
      }),
    ).rejects.toThrow(ValidationError);

    expect(biller.inquire).not.toHaveBeenCalled();
  });

  it("throws NotFoundError when getInquiry does not find the record", async () => {
    const { svc, payments } = makeService();
    payments.findBillInquiry.mockResolvedValueOnce(null);

    await expect(svc.getInquiry("missing-inq")).rejects.toThrow(NotFoundError);
  });
});
