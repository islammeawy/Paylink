import { createHmac, randomUUID } from "node:crypto";
import { Money } from "../../../shared/money";
import { HttpBillerAdapter, type HttpBillerConfig } from "./http-biller-adapter";
import type {
  BillerInquiryRequest,
  BillerPaymentRequest,
  BillerPaymentOutcome,
  BillerCallbackOutcome,
  BillerInquiryOutcome,
} from "../ports";

export class ElectroCoAdapter extends HttpBillerAdapter {
  constructor(config: HttpBillerConfig) {
    super(config);
  }

  protected async providerInquire(request: BillerInquiryRequest): Promise<unknown> {
    if (this.config.apiVersion === "V2") {
      const response = await this.fetchWithTimeout("/v2/inquiries", {
        method: "POST",
        body: JSON.stringify({
          meterId: request.billReference,
          requestId: randomUUID(),
        }),
      });
      return this.readJson(response);
    }

    const response = await this.fetchWithTimeout(
      `/bills/inquire?meterNumber=${encodeURIComponent(request.billReference)}`,
      { method: "GET" },
    );
    return this.readJson(response);
  }

  protected async providerPay(request: BillerPaymentRequest): Promise<unknown> {
    if (this.config.apiVersion === "V2") {
      const amountPiasters = Money.of(request.amount).multiply(100, 0).toFixedString(0);
      const body = JSON.stringify({
        meterId: request.billReference,
        amountPiasters,
        paymentId: request.paymentReference,
        signatureVersion: "HMAC-SHA256",
      });
      const secret = this.config.signingSecret ?? "";
      const signature = createHmac("sha256", secret).update(body).digest("hex");

      const response = await this.fetchWithTimeout("/v2/payments", {
        method: "POST",
        body,
        headers: { "x-paylink-signature": signature },
      });
      return this.readJson(response);
    }

    const response = await this.fetchWithTimeout("/payments/pay", {
      method: "POST",
      body: JSON.stringify({
        ref: request.paymentReference,
        meter: request.billReference,
        amount: request.amount,
      }),
    });
    return this.readJson(response);
  }

  protected async providerQueryStatus(
    billerCode: string,
    paymentReference: string,
  ): Promise<unknown> {
    if (this.config.apiVersion === "V2") {
      const secret = this.config.signingSecret ?? "";
      const signature = createHmac("sha256", secret)
        .update(paymentReference)
        .digest("hex");
      const response = await this.fetchWithTimeout(
        `/v2/payments/status?paymentId=${encodeURIComponent(paymentReference)}`,
        {
          method: "GET",
          headers: { "x-paylink-signature": signature },
        },
      );
      return this.readJson(response);
    }

    const response = await this.fetchWithTimeout(
      `/payments/status?ref=${encodeURIComponent(paymentReference)}&biller=${encodeURIComponent(billerCode)}`,
      { method: "GET" },
    );
    return this.readJson(response);
  }

  protected async providerHandleCallback(
    callbackKey: string,
    payload: unknown,
  ): Promise<unknown> {
    const value = payload as Record<string, unknown>;
    return {
      status: value.status,
      billerReference: value.billerReference ?? value.reference,
      code: value.code,
      message: value.message,
      callbackKey,
    };
  }

  async handleCallback(
    callbackKey: string,
    payload: unknown,
  ): Promise<BillerCallbackOutcome> {
    const response = await this.providerHandleCallback(callbackKey, payload);
    return {
      duplicate: false,
      paymentOutcome: ElectroCoAdapter.mapProviderResponse(response),
    };
  }

  async inquire(request: BillerInquiryRequest): Promise<BillerInquiryOutcome> {
    return super.inquire(request);
  }

  async pay(request: BillerPaymentRequest): Promise<BillerPaymentOutcome> {
    return super.pay(request);
  }
}
