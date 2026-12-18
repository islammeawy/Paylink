import { AquaCoAdapter } from "../adapters/aquaco.adapter";
import { ElectroCoAdapter } from "../adapters/electroco.adapter";
import { NetCoAdapter } from "../adapters/netco.adapter";
import { TopUpNetAdapter } from "../adapters/topupnet.adapter";
import type { BillerAdapterPort } from "../ports";
import type {
  BillerCallbackOutcome,
  BillerInquiryOutcome,
  BillerInquiryRequest,
  BillerPaymentOutcome,
  BillerPaymentRequest,
} from "../ports";

export class BillerAdapterFactory {
  create(billerCode: string): BillerAdapterPort {
    const code = billerCode.trim().toUpperCase();
    const electroV2 = process.env.ELECTROCO_API_VERSION?.toUpperCase() === "V2";
    const electroBase = process.env.ELECTROCO_API_URL ?? "http://electroco:4001";
    const aquaBase = process.env.AQUACO_API_URL ?? "http://aquaco:4002";
    const topUpBase = process.env.TOPUPNET_API_URL ?? "http://topupnet:4003";

    switch (code) {
      case "ELECTROCO":
        return new ElectroCoAdapter({
          baseUrl: electroBase,
          apiKey: process.env.ELECTROCO_API_KEY,
          signingSecret: process.env.ELECTROCO_SIGNING_SECRET,
          apiVersion: electroV2 ? "V2" : "V1",
        });
      case "AQUACO":
        return new AquaCoAdapter({ baseUrl: aquaBase });
      case "TOPUPNET":
        return new TopUpNetAdapter({ baseUrl: topUpBase });
      case "NETCO":
        return new NetCoAdapter();
      default:
        throw new Error(`Unsupported biller: ${billerCode}`);
    }
  }
}

export class FactoryBillerAdapter implements BillerAdapterPort {
  constructor(private readonly factory = new BillerAdapterFactory()) {}

  inquire(request: BillerInquiryRequest): Promise<BillerInquiryOutcome> {
    return this.factory.create(request.billerCode).inquire(request);
  }

  pay(request: BillerPaymentRequest): Promise<BillerPaymentOutcome> {
    return this.factory.create(request.billerCode).pay(request);
  }

  queryStatus(
    billerCode: string,
    paymentReference: string,
  ): Promise<BillerPaymentOutcome> {
    return this.factory.create(billerCode).queryStatus(
      billerCode,
      paymentReference,
    );
  }

  handleCallback(
    callbackKey: string,
    payload: unknown,
  ): Promise<BillerCallbackOutcome> {
    const value = (payload ?? {}) as Record<string, unknown>;
    const billerCode =
      typeof value.billerCode === "string" ? value.billerCode : "";
    if (!billerCode) {
      return Promise.reject(new Error("Callback must include billerCode"));
    }
    return this.factory
      .create(billerCode)
      .handleCallback(callbackKey, payload);
  }
}
