import {
  BillerUnavailableError,
  HttpBillerAdapter,
  type HttpBillerConfig,
} from "./http-biller-adapter";
import type {
  BillerInquiryRequest,
  BillerPaymentRequest,
} from "../ports";

export class AquaCoAdapter extends HttpBillerAdapter {
  constructor(config: HttpBillerConfig) {
    super(config);
  }

  protected async providerInquire(request: BillerInquiryRequest): Promise<unknown> {
    const response = await this.fetchWithTimeout("/soap/inquiry", {
      method: "POST",
      headers: { "content-type": "application/xml" },
      body: `<Inquiry><AccountNumber>${this.escapeXml(request.billReference)}</AccountNumber></Inquiry>`,
    });
    if (response.status >= 500) {
      throw new BillerUnavailableError(`Provider returned HTTP ${response.status}`);
    }
    const xml = await response.text();
    const amount = this.xmlValue(xml, "DueAmount") ?? "0";
    const status = this.xmlValue(xml, "Status") ?? "DUE";
    return { billAmount: amount, status };
  }

  protected async providerPay(request: BillerPaymentRequest): Promise<unknown> {
    const response = await this.fetchWithTimeout("/soap/payment", {
      method: "POST",
      headers: { "content-type": "application/xml" },
      body:
        `<Payment><PaymentReference>${this.escapeXml(request.paymentReference)}</PaymentReference>` +
        `<AccountNumber>${this.escapeXml(request.billReference)}</AccountNumber>` +
        `<Amount>${this.escapeXml(request.amount)}</Amount></Payment>`,
    });
    if (response.status >= 500) {
      throw new BillerUnavailableError(`Provider returned HTTP ${response.status}`);
    }
    const xml = await response.text();
    if (response.status >= 400) {
      return {
        code: this.xmlValue(xml, "ErrorCode") ?? "AQUA_PROVIDER_ERROR",
        message: this.xmlValue(xml, "Message") ?? "AquaCo refused the payment",
      };
    }
    return {
      status: this.xmlValue(xml, "Status") ?? "FAILED",
      billerReference: this.xmlValue(xml, "BillerReference"),
      code: this.xmlValue(xml, "ErrorCode"),
      message: this.xmlValue(xml, "Message"),
    };
  }

  protected async providerQueryStatus(
    billerCode: string,
    paymentReference: string,
  ): Promise<unknown> {
    const response = await this.fetchWithTimeout("/soap/status", {
      method: "POST",
      headers: { "content-type": "application/xml" },
      body:
        `<Status><Biller>${this.escapeXml(billerCode)}</Biller>` +
        `<PaymentReference>${this.escapeXml(paymentReference)}</PaymentReference></Status>`,
    });
    if (response.status >= 500) {
      throw new BillerUnavailableError(`Provider returned HTTP ${response.status}`);
    }
    const xml = await response.text();
    return {
      status: this.xmlValue(xml, "Status"),
      billerReference: this.xmlValue(xml, "BillerReference"),
      code: this.xmlValue(xml, "ErrorCode"),
      message: this.xmlValue(xml, "Message"),
    };
  }

  protected async providerHandleCallback(
    callbackKey: string,
    payload: unknown,
  ): Promise<unknown> {
    return payload;
  }

  private xmlValue(xml: string, tag: string): string | undefined {
    const match = new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml);
    return match?.[1]?.trim();
  }

  private escapeXml(value: string): string {
    return value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&apos;");
  }
}
