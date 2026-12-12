export const BILLER_ADAPTER_PORT = Symbol("BILLER_ADAPTER_PORT");
export const UNKNOWN_RETRY_DELAYS_MINUTES = [1, 5, 15] as const;

export interface BillerInquiryRequest {
  billerCode: string;
  billReference: string;
}

export interface BillerPaymentRequest {
  billerCode: string;
  paymentReference: string;
  billReference: string;
  amount: string;
  billerReference?: string;
}

export interface BillerInquiryOutcome {
  billReference: string;
  billAmount: string;
  billerStatus: "DUE" | "PAID" | "NOT_FOUND";
}

export interface BillerCallbackOutcome {
  duplicate: boolean;
  paymentOutcome: BillerPaymentOutcome;
}

export type BillerPaymentOutcome =
  | {
      status: "CONFIRMED";
      billerReference: string;
    }
  | {
      status: "REFUSED";
      billerReference?: string;
      reasonCode: string;
      message: string;
    }
  | {
      status: "UNKNOWN";
      billerReference?: string;
      message: string;
    };

export interface BillerAdapterPort {
  inquire(request: BillerInquiryRequest): Promise<BillerInquiryOutcome>;
  pay(request: BillerPaymentRequest): Promise<BillerPaymentOutcome>;
  queryStatus(
    billerCode: string,
    paymentReference: string,
  ): Promise<BillerPaymentOutcome>;
  handleCallback(
    callbackKey: string,
    payload: unknown,
  ): Promise<BillerCallbackOutcome>;
}
