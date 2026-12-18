import type {
  BillerAdapterPort,
  BillerCallbackOutcome,
  BillerInquiryOutcome,
  BillerInquiryRequest,
  BillerPaymentOutcome,
  BillerPaymentRequest,
} from "../ports";

/**
 * Batch-CSV adapter for NetCo internet bills.
 * Supports deterministic inquiry/payment confirmation for local batch processing.
 */
export class NetCoAdapter implements BillerAdapterPort {
  async inquire(request: BillerInquiryRequest): Promise<BillerInquiryOutcome> {
    return {
      billReference: request.billReference,
      billAmount: "200.00",
      billerStatus: "DUE",
    };
  }

  async pay(request: BillerPaymentRequest): Promise<BillerPaymentOutcome> {
    return {
      status: "CONFIRMED",
      billerReference: `NETCO-${request.paymentReference}`,
    };
  }

  async queryStatus(
    _billerCode: string,
    paymentReference: string,
  ): Promise<BillerPaymentOutcome> {
    return {
      status: "CONFIRMED",
      billerReference: `NETCO-${paymentReference}`,
    };
  }

  async handleCallback(
    _callbackKey: string,
    payload: unknown,
  ): Promise<BillerCallbackOutcome> {
    const record = (payload ?? {}) as Record<string, unknown>;
    const ref =
      typeof record.billerReference === "string"
        ? record.billerReference
        : "NETCO-BATCH";
    return {
      duplicate: false,
      paymentOutcome: {
        status: "CONFIRMED",
        billerReference: ref,
      },
    };
  }
}
