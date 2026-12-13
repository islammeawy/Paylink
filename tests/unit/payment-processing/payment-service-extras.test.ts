import { PaymentServiceImpl } from "../../../src/modules/payment-processing/application/payment.service";
import { PaymentState } from "../../../src/modules/payment-processing/domain";

describe("PaymentServiceImpl helper & callback methods", () => {
  const createService = () => {
    const payments = {
      findPayment: jest.fn(),
      findByBillerReference: jest.fn(),
      getUnknownRetryDelays: jest.fn().mockResolvedValue([1, 5, 15]),
      setUnknownRetryDelays: jest.fn().mockResolvedValue([2, 10, 30]),
      claimBillerCallback: jest.fn(),
    };
    const service = new PaymentServiceImpl(
      payments as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { publish: jest.fn() } as never,
    );
    return { service, payments };
  };

  it("returns payment DTO from getPayment and throws when missing", async () => {
    const { service, payments } = createService();
    payments.findPayment.mockResolvedValueOnce({
      id: "pay-1",
      customerId: "cust-1",
      inquiryId: null,
      idempotencyKey: "k-1",
      billerCode: "ELECTROCO",
      serviceId: "svc-1",
      billAmount: "100.00",
      feeAmount: "2.50",
      totalAmount: "102.50",
      state: PaymentState.COMPLETED,
      billerReference: "ELEC-1",
      failureReason: null,
    });

    const dto = await service.getPayment("pay-1");
    expect(dto.httpStatus).toBe(200);
    expect(dto.state).toBe(PaymentState.COMPLETED);

    payments.findPayment.mockResolvedValueOnce(null);
    await expect(service.getPayment("missing")).rejects.toThrow("Payment not found");
  });

  it("finds payment by biller reference or returns null", async () => {
    const { service, payments } = createService();
    payments.findByBillerReference.mockResolvedValueOnce(null);
    await expect(service.findByBillerReference("ELECTROCO", "REF-0")).resolves.toBeNull();

    payments.findByBillerReference.mockResolvedValueOnce({
      id: "pay-2",
      customerId: "cust-1",
      inquiryId: null,
      idempotencyKey: "k-2",
      billerCode: "ELECTROCO",
      serviceId: "svc-1",
      billAmount: "50.00",
      feeAmount: "2.50",
      totalAmount: "52.50",
      state: PaymentState.UNKNOWN,
      billerReference: "REF-2",
      failureReason: null,
    });
    const found = await service.findByBillerReference("ELECTROCO", "REF-2");
    expect(found?.httpStatus).toBe(202);
  });

  it("gets and updates unknown retry delays", async () => {
    const { service, payments } = createService();
    await expect(service.getUnknownRetryDelays()).resolves.toEqual([1, 5, 15]);
    await expect(service.setUnknownRetryDelays([2, 10, 30], "admin-1")).resolves.toEqual([2, 10, 30]);
    expect(payments.setUnknownRetryDelays).toHaveBeenCalledWith([2, 10, 30], "admin-1");
  });

  it("rejects empty callback key and ignores duplicate callbacks", async () => {
    const { service, payments } = createService();
    await expect(
      service.handleBillerCallback("TOPUPNET", "   ", { status: "success" }),
    ).rejects.toThrow("Callback key is required");

    payments.claimBillerCallback.mockResolvedValueOnce(false);
    await expect(
      service.handleBillerCallback("TOPUPNET", "cb-1", { paymentId: "pay-1" }),
    ).resolves.toEqual({ duplicate: true });
  });
});
