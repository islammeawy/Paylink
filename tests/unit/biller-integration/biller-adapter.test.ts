import { createHmac } from "node:crypto";
import { BillerAdapterFactory } from "../../../src/modules/biller-integration/factory/biller-adapter.factory";
import {
  BillerTimeoutError,
  BillerUnavailableError,
  HttpBillerAdapter,
} from "../../../src/modules/biller-integration/adapters/http-biller-adapter";
import { ElectroCoAdapter } from "../../../src/modules/biller-integration/adapters/electroco.adapter";
import { AquaCoAdapter } from "../../../src/modules/biller-integration/adapters/aquaco.adapter";
import { TopUpNetAdapter } from "../../../src/modules/biller-integration/adapters/topupnet.adapter";
import { UNKNOWN_RETRY_DELAYS_MINUTES } from "../../../src/modules/biller-integration/ports/biller-adapter.port";

describe("Biller integration domain adapters", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("uses a 10-second timeout for live HTTP biller calls", () => {
    expect(HttpBillerAdapter.timeoutMilliseconds).toBe(10_000);
  });

  it("schedules Unknown retries after 1, 5, and 15 minutes", () => {
    expect(UNKNOWN_RETRY_DELAYS_MINUTES).toEqual([1, 5, 15]);
  });

  it("creates protocol-specific adapters through the factory", () => {
    const factory = new BillerAdapterFactory();

    expect(factory.create("ELECTROCO")).toBeInstanceOf(ElectroCoAdapter);
    expect(factory.create("AQUACO")).toBeInstanceOf(AquaCoAdapter);
    expect(factory.create("TOPUPNET")).toBeInstanceOf(TopUpNetAdapter);
    expect(() => factory.create("UNKNOWN_BILLER")).toThrow(
      "Unsupported biller: UNKNOWN_BILLER",
    );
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

  describe("ElectroCo V1", () => {
    it("handles immediate confirmation and refusal responses", async () => {
      const adapter = new ElectroCoAdapter({
        baseUrl: "http://electroco:4001",
        apiVersion: "V1",
      });

      global.fetch = jest.fn().mockResolvedValueOnce({
        status: 200,
        json: async () => ({ status: "CONFIRMED", billerReference: "ELEC-101" }),
      } as Response);

      const confirmed = await adapter.pay({
        billerCode: "ELECTROCO",
        paymentReference: "PAY-101",
        billReference: "1234567890",
        amount: "350.00",
      });
      expect(confirmed).toEqual({ status: "CONFIRMED", billerReference: "ELEC-101" });

      global.fetch = jest.fn().mockResolvedValueOnce({
        status: 400,
        json: async () => ({
          status: "FAILED",
          code: "ELEC_INVALID_METER",
          message: "Meter not found",
        }),
      } as Response);

      const refused = await adapter.pay({
        billerCode: "ELECTROCO",
        paymentReference: "PAY-102",
        billReference: "0000000000",
        amount: "350.00",
      });
      expect(refused).toEqual({
        status: "REFUSED",
        reasonCode: "ELEC_INVALID_METER",
        message: "Meter not found",
      });
    });
  });

  describe("ElectroCo V2 change request", () => {
    it("converts EGP to exact piasters, renames fields, and signs requests with HMAC-SHA256", async () => {
      const secret = "test-electro-secret";
      const adapter = new ElectroCoAdapter({
        baseUrl: "http://electroco:4001",
        apiVersion: "V2",
        signingSecret: secret,
      });

      const fetchMock = jest.fn().mockResolvedValueOnce({
        status: 200,
        json: async () => ({ status: "CONFIRMED", billerReference: "ELEC-V2-99" }),
      } as Response);
      global.fetch = fetchMock;

      const outcome = await adapter.pay({
        billerCode: "ELECTROCO",
        paymentReference: "PAY-V2-1",
        billReference: "9876543210",
        amount: "1.005",
      });

      expect(outcome).toEqual({ status: "CONFIRMED", billerReference: "ELEC-V2-99" });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe("http://electroco:4001/v2/payments");
      const parsedBody = JSON.parse(String(init.body)) as Record<string, string>;
      expect(parsedBody).toEqual({
        meterId: "9876543210",
        amountPiasters: "101",
        paymentId: "PAY-V2-1",
        signatureVersion: "HMAC-SHA256",
      });

      const expectedSig = createHmac("sha256", secret)
        .update(String(init.body))
        .digest("hex");
      expect((init.headers as Record<string, string>)["x-paylink-signature"]).toBe(
        expectedSig,
      );
    });

    it("uses signed v2 status query endpoint when apiVersion is V2", async () => {
      const secret = "test-electro-secret";
      const adapter = new ElectroCoAdapter({
        baseUrl: "http://electroco:4001",
        apiVersion: "V2",
        signingSecret: secret,
      });

      const fetchMock = jest.fn().mockResolvedValueOnce({
        status: 200,
        json: async () => ({ status: "CONFIRMED", billerReference: "ELEC-V2-77" }),
      } as Response);
      global.fetch = fetchMock;

      const outcome = await adapter.queryStatus("ELECTROCO", "PAY-V2-77");
      expect(outcome).toEqual({ status: "CONFIRMED", billerReference: "ELEC-V2-77" });

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe("http://electroco:4001/v2/payments/status?paymentId=PAY-V2-77");
      const expectedSig = createHmac("sha256", secret)
        .update("PAY-V2-77")
        .digest("hex");
      expect((init.headers as Record<string, string>)["x-paylink-signature"]).toBe(
        expectedSig,
      );
    });
  });

  describe("AquaCo SOAP/XML", () => {
    it("serializes XML requests and normalizes XML confirmation and error codes", async () => {
      const adapter = new AquaCoAdapter({ baseUrl: "http://aquaco:4002" });

      global.fetch = jest.fn().mockResolvedValueOnce({
        status: 200,
        text: async () =>
          "<Inquiry><DueAmount>145.50</DueAmount><Status>DUE</Status></Inquiry>",
      } as Response);

      const inquiry = await adapter.inquire({
        billerCode: "AQUACO",
        billReference: "ACC&123",
      });
      expect(inquiry).toEqual({
        billReference: "ACC&123",
        billAmount: "145.50",
        billerStatus: "DUE",
      });

      const fetchPayMock = jest.fn().mockResolvedValueOnce({
        status: 400,
        text: async () =>
          "<Payment><ErrorCode>AQUA_OVER_BILL</ErrorCode><Message>Amount exceeds bill</Message></Payment>",
      } as Response);
      global.fetch = fetchPayMock;

      const refused = await adapter.pay({
        billerCode: "AQUACO",
        paymentReference: "PAY-AQUA-1",
        billReference: "ACC&123",
        amount: "500.00",
      });
      expect(refused).toEqual({
        status: "REFUSED",
        reasonCode: "AQUA_OVER_BILL",
        message: "Amount exceeds bill",
      });
      const [, init] = fetchPayMock.mock.calls[0] as [string, RequestInit];
      expect(String(init.body)).toContain("<AccountNumber>ACC&amp;123</AccountNumber>");
    });
  });

  describe("TopUpNet async & callbacks", () => {
    it("returns UNKNOWN on ACCEPTED and deduplicates identical callbacks", async () => {
      const adapter = new TopUpNetAdapter({ baseUrl: "http://topupnet:4003" });

      global.fetch = jest.fn().mockResolvedValueOnce({
        status: 202,
        json: async () => ({
          status: "ACCEPTED",
          paymentReference: "PAY-TOP-1",
          message: "Top-up accepted",
        }),
      } as Response);

      const payOutcome = await adapter.pay({
        billerCode: "TOPUPNET",
        paymentReference: "PAY-TOP-1",
        billReference: "01012345678",
        amount: "50.00",
      });
      expect(payOutcome).toEqual({
        status: "UNKNOWN",
        billerReference: undefined,
        message: "Top-up accepted",
      });

      const first = await adapter.handleCallback("cb-key-1", {
        billerCode: "TOPUPNET",
        paymentReference: "PAY-TOP-1",
        status: "SUCCESS",
        billerReference: "TOP-999",
      });
      expect(first).toEqual({
        duplicate: false,
        paymentOutcome: { status: "CONFIRMED", billerReference: "TOP-999" },
      });

      const second = await adapter.handleCallback("cb-key-1", {
        billerCode: "TOPUPNET",
        paymentReference: "PAY-TOP-1",
        status: "SUCCESS",
        billerReference: "TOP-999",
      });
      expect(second.duplicate).toBe(true);
    });
  });

  describe("Timeout and outage isolation", () => {
    it("throws BillerTimeoutError when a biller request aborts on timeout", async () => {
      const adapter = new ElectroCoAdapter({ baseUrl: "http://electroco:4001" });
      const abortError = new Error("The operation was aborted");
      abortError.name = "AbortError";
      global.fetch = jest.fn().mockRejectedValueOnce(abortError);

      await expect(
        adapter.pay({
          billerCode: "ELECTROCO",
          paymentReference: "PAY-TO-1",
          billReference: "1234567890",
          amount: "50.00",
        }),
      ).rejects.toBeInstanceOf(BillerTimeoutError);
    });

    it("isolates a biller outage without affecting other billers", async () => {
      const factory = new BillerAdapterFactory();

      global.fetch = jest.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("electroco")) {
          return { status: 503 } as Response;
        }
        return {
          status: 200,
          text: async () =>
            "<Payment><Status>CONFIRMED</Status><BillerReference>AQUA-OK</BillerReference></Payment>",
        } as Response;
      });

      await expect(
        factory.create("ELECTROCO").pay({
          billerCode: "ELECTROCO",
          paymentReference: "PAY-OUT-1",
          billReference: "1234567890",
          amount: "50.00",
        }),
      ).rejects.toBeInstanceOf(BillerUnavailableError);

      const aquaResult = await factory.create("AQUACO").pay({
        billerCode: "AQUACO",
        paymentReference: "PAY-OK-1",
        billReference: "12345678",
        amount: "50.00",
      });
      expect(aquaResult).toEqual({ status: "CONFIRMED", billerReference: "AQUA-OK" });
    });
  });
});
