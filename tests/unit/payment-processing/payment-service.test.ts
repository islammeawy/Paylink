import { PaymentServiceImpl } from "../../../src/modules/payment-processing/application/payment.service";
import { PaymentState } from "../../../src/modules/payment-processing/domain";

const inquiry = {
  id: "inq-1",
  customerId: "customer-1",
  serviceId: "service-1",
  billReference: "bill-1",
  billAmount: "25.00",
  feeAmount: "0.00",
  totalAmount: "25.00",
  expiresAt: new Date(Date.now() + 60_000),
};

function setup(valid = true) {
  const paymentRecord = {
    id: "payment-1",
    customerId: "customer-1",
    inquiryId: "inq-1",
    idempotencyKey: "key-1",
    billerCode: "TOPUPNET",
    serviceId: "service-1",
    billAmount: "25.00",
    feeAmount: "0.00",
    totalAmount: "25.00",
    state: PaymentState.COMPLETED,
    billerReference: "tx-1",
  };
  const repository = {
    lockBillInquiry: jest.fn().mockResolvedValue(inquiry),
    getDailyUsedAmount: jest.fn().mockResolvedValue("45.00"),
    acquireIdempotency: jest.fn().mockResolvedValue({
      kind: "REPLAY",
      requestHash: "hash",
      paymentId: paymentRecord.id,
    }),
    findPayment: jest.fn().mockResolvedValue(paymentRecord),
    findPaymentByIdempotency: jest.fn(),
    createPayment: jest.fn(),
    transitionPayment: jest.fn(),
    storeIdempotencyResponse: jest.fn(),
    scheduleUnknownRetries: jest.fn(),
    listDueUnknownRetries: jest.fn(),
    completeRetryAttempt: jest.fn(),
    exhaustPendingRetries: jest.fn(),
  };
  const wallet = {
    findAccount: jest.fn().mockResolvedValue({ id: "customer-1", tier: "BASIC", role: "CUSTOMER", walletId: "wallet-1" }),
    hold: jest.fn(), capture: jest.fn(), release: jest.fn(),
  };
  const catalog = {
    getServiceConfig: jest.fn().mockResolvedValue({
      billerId: "biller-1", billerCode: "TOPUPNET", serviceId: "service-1",
    }),
    validatePaymentInput: jest.fn().mockResolvedValue({ valid }),
  };
  const fees = { calculateFee: jest.fn().mockResolvedValue({ billAmount: "25.00", feeAmount: "0.00", totalAmount: "25.00" }) };
  const fraud = { evaluate: jest.fn().mockResolvedValue({ allowed: true }) };
  const biller = { pay: jest.fn(), queryStatus: jest.fn() };
  const events = { publish: jest.fn(), publishAll: jest.fn() };
  return {
    service: new PaymentServiceImpl(repository as never, wallet as never, catalog as never, fees as never, fraud as never, biller as never, events as never),
    repository, wallet, catalog, biller, fraud,
  };
}

const command = {
  customerId: "customer-1",
  walletId: "wallet-1",
  inquiryId: "inq-1",
  idempotencyKey: "key-1",
  billReference: "bill-1",
  inputs: { phone: "01000000000" },
};

describe("PaymentService Phase 2 guards", () => {
  it("validates biller inputs before acquiring idempotency or charging", async () => {
    const { service, repository, wallet, catalog } = setup(false);
    await expect(service.pay(command)).rejects.toMatchObject({ code: "INVALID_PAYMENT_INPUT" });
    expect(catalog.validatePaymentInput).toHaveBeenCalled();
    expect(repository.acquireIdempotency).not.toHaveBeenCalled();
    expect(wallet.hold).not.toHaveBeenCalled();
  });

  it("replays the original payment without a second hold or biller call", async () => {
    const { service, wallet, biller } = setup();
    const result = await service.pay(command);
    expect(result.id).toBe("payment-1");
    expect(result.state).toBe(PaymentState.COMPLETED);
    expect(wallet.hold).not.toHaveBeenCalled();
    expect(biller.pay).not.toHaveBeenCalled();
  });

  it("passes today's bill-only usage to the fraud port", async () => {
    const { service, repository, fraud } = setup();
    await service.pay(command);

    expect(repository.getDailyUsedAmount).toHaveBeenCalledWith("customer-1");
    expect(fraud.evaluate).toHaveBeenCalledWith(expect.objectContaining({
      customerId: "customer-1",
      billAmount: "25.00",
      dailyUsedAmount: "45.00",
    }));
  });
});
