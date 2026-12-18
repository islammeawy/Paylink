import { BillerAdapterFactory } from "../../../src/modules/biller-integration/factory/biller-adapter.factory";
import { NetCoAdapter } from "../../../src/modules/biller-integration/adapters/netco.adapter";

describe("NetCoAdapter & BillerAdapterFactory", () => {
  it("creates NetCoAdapter for NETCO without throwing Unsupported biller", async () => {
    const factory = new BillerAdapterFactory();
    const adapter = factory.create("NETCO");

    expect(adapter).toBeInstanceOf(NetCoAdapter);

    const inquiry = await adapter.inquire({
      billerCode: "NETCO",
      billReference: "0212345678",
    });
    expect(inquiry).toEqual({
      billReference: "0212345678",
      billAmount: "200.00",
      billerStatus: "DUE",
    });

    const payment = await adapter.pay({
      billerCode: "NETCO",
      paymentReference: "pay-netco-1",
      billReference: "0212345678",
      amount: "200.00",
    });
    expect(payment).toEqual({
      status: "CONFIRMED",
      billerReference: "NETCO-pay-netco-1",
    });

    const status = await adapter.queryStatus("NETCO", "pay-netco-1");
    expect(status).toEqual({
      status: "CONFIRMED",
      billerReference: "NETCO-pay-netco-1",
    });

    const cb = await adapter.handleCallback("cb-1", { billerReference: "NETCO-CB-1" });
    expect(cb).toEqual({
      duplicate: false,
      paymentOutcome: {
        status: "CONFIRMED",
        billerReference: "NETCO-CB-1",
      },
    });
  });
});
