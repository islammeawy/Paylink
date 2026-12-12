export const BILLER_GATEWAY_PORT = Symbol("BILLER_GATEWAY_PORT");

export interface BillerInquiryRequest {
  billerCode: string;
  serviceCode: string;
  inputs: Record<string, string>;
}

export interface BillerInquiryResponse {
  billerCode: string;
  serviceCode: string;
  billReference: string;
  billAmount: string;
  currency: "EGP";
  billerInquiryRef?: string;
  rawDetails?: Record<string, unknown>;
}

export interface BillerDispatchRequest {
  paymentId: string;
  paymentReference: string;
  billerCode: string;
  serviceCode: string;
  inputs: Record<string, string>;
  billAmount: string;
  idempotencyKey: string;
  timeoutMs: number;
}

export type BillerDispatchStatus =
  | "CONFIRMED"
  | "ACCEPTED_ASYNC"
  | "REFUSED"
  | "TIMEOUT";

export interface BillerDispatchResult {
  status: BillerDispatchStatus;
  billerTransactionRef?: string;
  errorCode?: string;
  errorMessage?: string;
  respondedAt: Date;
}

export interface BillerStatusQueryRequest {
  paymentId: string;
  paymentReference: string;
  billerCode: string;
  billerTransactionRef?: string;
}

export type BillerStatusQueryOutcome =
  | "CONFIRMED"
  | "REFUSED"
  | "PENDING"
  | "TIMEOUT";

export interface BillerStatusQueryResult {
  status: BillerStatusQueryOutcome;
  billerTransactionRef?: string;
  errorCode?: string;
  errorMessage?: string;
  queriedAt: Date;
}

export interface BillerCallbackContract {
  callbackId: string;
  billerCode: string;
  paymentReference: string;
  billerTransactionRef?: string;
  status: "SUCCESS" | "FAILED";
  errorCode?: string;
  errorMessage?: string;
  receivedAt: Date;
}

/**
 * Outbound application port defining the contract PaymentProcessing requires
 * from Student 4's Biller Integration module (inquire, dispatch, status query).
 *
 * TODO(student4): Replace StubBillerGatewayAdapter binding with Student 4's
 * exported BillerIntegrationModule gateway once implemented.
 */
export interface BillerGatewayPort {
  inquire(request: BillerInquiryRequest): Promise<BillerInquiryResponse>;
  dispatchPayment(request: BillerDispatchRequest): Promise<BillerDispatchResult>;
  queryPaymentStatus(
    request: BillerStatusQueryRequest,
  ): Promise<BillerStatusQueryResult>;
}
