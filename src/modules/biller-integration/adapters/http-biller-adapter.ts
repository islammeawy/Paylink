import { Injectable } from "@nestjs/common";
import { ServiceUnavailableError } from "../../../shared/errors";
import type {
  BillerAdapterPort,
  BillerCallbackOutcome,
  BillerInquiryOutcome,
  BillerInquiryRequest,
  BillerPaymentOutcome,
  BillerPaymentRequest,
} from "../ports";

export interface HttpBillerConfig {
  baseUrl: string;
  apiKey?: string;
  signingSecret?: string;
  apiVersion?: "V1" | "V2";
}

@Injectable()
export abstract class HttpBillerAdapter implements BillerAdapterPort {
  static readonly timeoutMilliseconds = 10_000;

  protected constructor(protected readonly config: HttpBillerConfig) {}

  protected abstract providerInquire(request: BillerInquiryRequest): Promise<unknown>;
  protected abstract providerPay(request: BillerPaymentRequest): Promise<unknown>;
  protected abstract providerQueryStatus(
    billerCode: string,
    paymentReference: string,
  ): Promise<unknown>;
  protected abstract providerHandleCallback(
    callbackKey: string,
    payload: unknown,
  ): Promise<unknown>;

  async inquire(request: BillerInquiryRequest): Promise<BillerInquiryOutcome> {
    const response = await this.providerInquire(request);
    return this.mapInquiryResponse(request, response);
  }

  async pay(request: BillerPaymentRequest): Promise<BillerPaymentOutcome> {
    const response = await this.providerPay(request);
    return HttpBillerAdapter.mapProviderResponse(response);
  }

  async queryStatus(
    billerCode: string,
    paymentReference: string,
  ): Promise<BillerPaymentOutcome> {
    const response = await this.providerQueryStatus(billerCode, paymentReference);
    return HttpBillerAdapter.mapProviderResponse(response);
  }

  async handleCallback(
    callbackKey: string,
    payload: unknown,
  ): Promise<BillerCallbackOutcome> {
    const response = await this.providerHandleCallback(callbackKey, payload);
    return {
      duplicate: false,
      paymentOutcome: HttpBillerAdapter.mapProviderResponse(response),
    };
  }

  protected async fetchWithTimeout(
    path: string,
    init: RequestInit,
  ): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      HttpBillerAdapter.timeoutMilliseconds,
    );
    try {
      return await fetch(`${this.config.baseUrl}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          ...(this.config.apiKey
            ? { authorization: `Bearer ${this.config.apiKey}` }
            : {}),
          ...init.headers,
        },
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new BillerTimeoutError();
      }
      throw new BillerUnavailableError(error);
    } finally {
      clearTimeout(timeout);
    }
  }

  protected async readJson(response: Response): Promise<unknown> {
    if (response.status >= 500) {
      throw new BillerUnavailableError(
        `Provider returned HTTP ${response.status}`,
      );
    }
    return response.json();
  }

  protected mapInquiryResponse(
    request: BillerInquiryRequest,
    response: unknown,
  ): BillerInquiryOutcome {
    const value = response as Record<string, unknown>;
    const billAmount =
      typeof value.billAmount === "string" || typeof value.billAmount === "number"
        ? String(value.billAmount)
        : typeof value.amount === "string" || typeof value.amount === "number"
          ? String(value.amount)
          : "0";
    const status =
      value.status === "PAID"
        ? "PAID"
        : value.status === "NOT_FOUND"
          ? "NOT_FOUND"
          : "DUE";

    return {
      billReference: request.billReference,
      billAmount,
      billerStatus: status,
    };
  }

  static mapProviderResponse(response: unknown): BillerPaymentOutcome {
    const value = (response ?? {}) as Record<string, unknown>;

    if (value.status === "CONFIRMED" || value.status === "SUCCESS") {
      return {
        status: "CONFIRMED",
        billerReference:
          typeof value.billerReference === "string"
            ? value.billerReference
            : typeof value.reference === "string"
              ? value.reference
              : "UNKNOWN",
      };
    }

    if (value.status === "UNKNOWN" || value.status === "ACCEPTED") {
      return {
        status: "UNKNOWN",
        billerReference:
          typeof value.billerReference === "string"
            ? value.billerReference
            : undefined,
        message:
          typeof value.message === "string"
            ? value.message
            : "Payment is pending provider confirmation",
      };
    }

    if (
      typeof value.code === "string" ||
      value.status === "FAILED" ||
      value.status === "REFUSED"
    ) {
      return {
        status: "REFUSED",
        billerReference:
          typeof value.billerReference === "string"
            ? value.billerReference
            : typeof value.reference === "string"
              ? value.reference
              : undefined,
        reasonCode:
          typeof value.code === "string"
            ? value.code
            : "BILLER_REFUSED",
        message:
          typeof value.message === "string"
            ? value.message
            : "Biller refused the payment",
      };
    }

    return {
      status: "UNKNOWN",
      message: "Provider returned an unrecognized response",
    };
  }
}

export class BillerTimeoutError extends ServiceUnavailableError {
  constructor() {
    super("Biller request timed out", "BILLER_TIMEOUT");
    this.name = "BillerTimeoutError";
  }
}

export class BillerUnavailableError extends ServiceUnavailableError {
  constructor(reason: unknown) {
    super(
      reason instanceof Error
        ? reason.message
        : typeof reason === "string"
          ? reason
          : "Biller unavailable",
      "BILLER_UNAVAILABLE",
    );
    this.name = "BillerUnavailableError";
  }
}
