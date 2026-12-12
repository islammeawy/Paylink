export const BILLER_ADAPTER_PORT = Symbol("BILLER_ADAPTER_PORT");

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
  pay(request: BillerPaymentRequest): Promise<BillerPaymentOutcome>;
  queryStatus(
    billerCode: string,
    paymentReference: string,
  ): Promise<BillerPaymentOutcome>;
}
