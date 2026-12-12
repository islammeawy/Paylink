import { createHash } from "node:crypto";
import { HttpBillerAdapter, type HttpBillerConfig } from "./http-biller-adapter";
import type {
  BillerCallbackOutcome,
  BillerPaymentOutcome,
  BillerPaymentRequest,
  BillerInquiryRequest,
  BillerInquiryOutcome,
} from "../ports";

export class TopUpNetAdapter extends HttpBillerAdapter {
  private readonly callbackKeys = new Set<string>();

  constructor(config: HttpBillerConfig) {
    super(config);
  }

  protected async providerInquire(
    request: BillerInquiryRequest,
  ): Promise<unknown> {
    const response = await this.fetchWithTimeout(
      `/topups/inquire?phone=${encodeURIComponent(request.billReference)}`,
      { method: "GET" },
    );
    return this.readJson(response);
  }

  protected async providerPay(request: BillerPaymentRequest): Promise<unknown> {
    const response = await this.fetchWithTimeout("/topups/pay", {
      method: "POST",
      body: JSON.stringify({
        paymentReference: request.paymentReference,
        phoneNumber: request.billReference,
        amount: request.amount,
      }),
    });
    return this.readJson(response);
  }

  protected async providerQueryStatus(
    billerCode: string,
    paymentReference: string,
  ): Promise<unknown> {
    const response = await this.fetchWithTimeout(
      `/topups/status/${encodeURIComponent(paymentReference)}?biller=${encodeURIComponent(billerCode)}`,
      { method: "GET" },
    );
    return this.readJson(response);
  }

  protected async providerHandleCallback(
    callbackKey: string,
    payload: unknown,
  ): Promise<unknown> {
    return payload;
  }

  async handleCallback(
    callbackKey: string,
    payload: unknown,
  ): Promise<BillerCallbackOutcome> {
    const normalizedKey = callbackKey.trim();
    if (!normalizedKey) {
      throw new Error("Callback key is required");
    }
    const payloadHash = createHash("sha256")
      .update(JSON.stringify(payload))
      .digest("hex");
    const key = `${normalizedKey}:${payloadHash}`;

    if (this.callbackKeys.has(key)) {
      return {
        duplicate: true,
        paymentOutcome: {
          status: "UNKNOWN",
          message: "Duplicate callback ignored",
        },
      };
    }
    this.callbackKeys.add(key);

    const value = (payload ?? {}) as Record<string, unknown>;
    const outcome = TopUpNetAdapter.mapProviderResponse({
      status: value.status,
      billerReference: value.billerReference ?? value.reference,
      code: value.code,
      message: value.message,
    });
    return { duplicate: false, paymentOutcome: outcome };
  }

  async inquire(request: BillerInquiryRequest): Promise<BillerInquiryOutcome> {
    const response = await this.providerInquire(request);
    return this.mapInquiryResponse(request, response);
  }

  async pay(request: BillerPaymentRequest): Promise<BillerPaymentOutcome> {
    return super.pay(request);
  }
}
