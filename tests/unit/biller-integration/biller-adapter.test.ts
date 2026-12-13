import { BillerAdapterFactory } from "../../../src/modules/biller-integration/factory/biller-adapter.factory";
import { HttpBillerAdapter } from "../../../src/modules/biller-integration/adapters/http-biller-adapter";
import { UNKNOWN_RETRY_DELAYS_MINUTES } from "../../../src/modules/biller-integration/ports/biller-adapter.port";

describe("Biller integration domain adapters", () => {
  it("uses a 10-second timeout for live HTTP biller calls", () => {
    expect(HttpBillerAdapter.timeoutMilliseconds).toBe(10_000);
  });

  it("schedules Unknown retries after 1, 5, and 15 minutes", () => {
    expect(UNKNOWN_RETRY_DELAYS_MINUTES).toEqual([1, 5, 15]);
  });

  it("creates protocol-specific adapters through the factory", () => {
    const factory = new BillerAdapterFactory();

    expect(factory.create("ELECTROCO").constructor.name).toBe("ElectroCoAdapter");
    expect(factory.create("AQUACO").constructor.name).toBe("AquaCoAdapter");
    expect(factory.create("TOPUPNET").constructor.name).toBe("TopUpNetAdapter");
  });

  it("maps provider errors to domain outcomes", () => {
    expect(
      HttpBillerAdapter.mapProviderResponse({
        status: "CONFIRMED",
        billerReference: "EXT-1",
      }),
    ).toEqual({ status: "CONFIRMED", billerReference: "EXT-1" });

    expect(
      HttpBillerAdapter.mapProviderResponse({
        code: "AQUA_OVER_BILL",
        message: "Amount exceeds bill",
      }),
    ).toEqual({
      status: "REFUSED",
      reasonCode: "AQUA_OVER_BILL",
      message: "Amount exceeds bill",
    });
  });
});
