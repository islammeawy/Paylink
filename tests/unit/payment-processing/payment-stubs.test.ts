import {
  StubBillerGatewayAdapter,
  StubPaymentEventPublisher,
  StubWalletGatewayAdapter,
} from "../../../src/modules/payment-processing/infrastructure";
import { ServiceUnavailableError, ValidationError } from "../../../src/shared/errors";
import { PAYMENT_EVENT_TYPES } from "../../../src/shared/events";

describe("Phase 1 PaymentProcessing Stubs", () => {
  it("StubWalletGatewayAdapter executes exact decimal hold, capture, and release", async () => {
    const wallet = new StubWalletGatewayAdapter();
    wallet.seedAccount({
      customerId: "cust-1",
      walletId: "wal-1",
      userTier: "BASIC",
      isAgent: false,
      availableBalance: "500.00",
      heldBalance: "0.00",
    });

    const hold = await wallet.holdFunds({
      customerId: "cust-1",
      paymentId: "pay-1",
      totalAmount: "352.50",
      idempotencyKey: "idem-1",
    });
    expect(hold.availableBalance).toBe("147.50");
    expect(hold.heldBalance).toBe("352.50");

    const release = await wallet.releaseHold({
      customerId: "cust-1",
      paymentId: "pay-1",
      totalAmount: "352.50",
      reason: "Biller refused",
      idempotencyKey: "idem-1-rel",
    });
    expect(release.availableBalance).toBe("500.00");
    expect(release.heldBalance).toBe("0.00");

    await wallet.holdFunds({
      customerId: "cust-1",
      paymentId: "pay-2",
      totalAmount: "100.00",
      idempotencyKey: "idem-2",
    });
    const capture = await wallet.captureHeldFunds({
      customerId: "cust-1",
      paymentId: "pay-2",
      billAmount: "97.50",
      feeAmount: "2.50",
      totalAmount: "100.00",
      idempotencyKey: "idem-2-cap",
    });
    expect(capture.availableBalance).toBe("400.00");
    expect(capture.heldBalance).toBe("0.00");

    await expect(
      wallet.holdFunds({
        customerId: "cust-1",
        paymentId: "pay-3",
        totalAmount: "900.00",
        idempotencyKey: "idem-3",
      }),
    ).rejects.toThrow(ValidationError);
  });

  it("StubBillerGatewayAdapter fails explicitly until Student 4 implements adapters", async () => {
    const biller = new StubBillerGatewayAdapter();

    await expect(
      biller.inquire({
        billerCode: "ELECTROCO",
        serviceCode: "ELECTRICITY",
        inputs: { meterNumber: "123456" },
      }),
    ).rejects.toThrow(ServiceUnavailableError);

    await expect(
      biller.dispatchPayment({
        paymentId: "pay-1",
        paymentReference: "PL-1",
        billerCode: "ELECTROCO",
        serviceCode: "ELECTRICITY",
        inputs: { meterNumber: "123456" },
        billAmount: "350.00",
        idempotencyKey: "idem-1",
        timeoutMs: 10000,
      }),
    ).rejects.toThrow(ServiceUnavailableError);

    await expect(
      biller.queryPaymentStatus({
        paymentId: "pay-1",
        paymentReference: "PL-1",
        billerCode: "ELECTROCO",
      }),
    ).rejects.toThrow(ServiceUnavailableError);
  });

  it("StubPaymentEventPublisher records published events in memory", async () => {
    const publisher = new StubPaymentEventPublisher();
    await publisher.publish({
      eventId: "e1",
      eventType: PAYMENT_EVENT_TYPES.INITIATED,
      occurredAt: "2026-12-13T00:00:00.000Z",
      correlationId: "c1",
      aggregateId: "p1",
      aggregateType: "Payment",
      payload: {
        paymentId: "p1",
        customerId: "cust-1",
        billerId: "b1",
        billerCode: "ELECTROCO",
        serviceId: "s1",
        serviceCode: "ELEC",
        billReference: "123456",
        billAmount: "350.00",
        feeAmount: "2.50",
        totalAmount: "352.50",
        idempotencyKey: "idem-1",
      },
    });

    expect(publisher.getPublishedEvents()).toHaveLength(1);
    publisher.clear();
    expect(publisher.getPublishedEvents()).toHaveLength(0);
  });
});
