import type { PaymentState } from "../domain";

export const PAYMENT_REPOSITORY = Symbol("PAYMENT_REPOSITORY");

export interface LockBillInquiryDto {
  id: string;
  customerId: string;
  serviceId: string;
  billReference: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  expiresAt: Date;
}

export interface IdempotencyAcquireResult {
  kind: "NEW" | "REPLAY" | "CONFLICT" | "PROCESSING";
  requestHash: string;
  paymentId?: string;
  responsePayload?: unknown;
}

export interface CreatePaymentRecord {
  customerId: string;
  agentId?: string;
  inquiryId: string;
  idempotencyKey: string;
  billerCode: string;
  serviceId: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  state: PaymentState;
  failureReason?: string;
}

export interface CreateBillInquiryRecord {
  customerId: string;
  serviceId: string;
  billReference: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  expiresAt: Date;
}

export interface PaymentRepositoryPort {
  createBillInquiry(record: CreateBillInquiryRecord): Promise<LockBillInquiryDto>;
  findBillInquiry(inquiryId: string): Promise<LockBillInquiryDto | null>;
  acquireIdempotency(
    customerId: string,
    idempotencyKey: string,
    requestHash: string,
  ): Promise<IdempotencyAcquireResult>;
  storeIdempotencyResponse(
    customerId: string,
    idempotencyKey: string,
    paymentId: string,
    status: "PROCESSING" | "COMPLETED" | "FAILED",
    responsePayload: unknown,
  ): Promise<void>;
  releaseProcessingIdempotency(customerId: string, idempotencyKey: string): Promise<void>;
  lockBillInquiry(inquiryId: string, customerId: string): Promise<LockBillInquiryDto>;
  getDailyUsedAmount(customerId: string, at?: Date): Promise<string>;
  createPayment(record: CreatePaymentRecord): Promise<{ id: string }>;
  transitionPayment(
    paymentId: string,
    nextState: PaymentState,
    cause: string,
    actorId: string,
    billerReference?: string,
    failureReason?: string,
  ): Promise<void>;
  findPayment(paymentId: string): Promise<PaymentRecordDto | null>;
  findPaymentByIdempotency(
    customerId: string,
    idempotencyKey: string,
  ): Promise<PaymentRecordDto | null>;
  scheduleUnknownRetries(paymentId: string, now?: Date): Promise<Date[] | void>;
  claimBillerCallback(
    billerCode: string,
    callbackKey: string,
    payloadHash: string,
    paymentId?: string,
  ): Promise<boolean>;
  getUnknownRetryDelays(): Promise<number[]>;
  setUnknownRetryDelays(delays: number[], actorId: string): Promise<number[]>;
  findByBillerReference(
    billerCode: string,
    billerReference: string,
  ): Promise<PaymentRecordDto | null>;
  listDueUnknownRetries(now: Date, limit: number): Promise<DueRetryAttemptDto[]>;
  completeRetryAttempt(
    id: string,
    outcome: "SUCCEEDED" | "FAILED" | "EXHAUSTED",
    error?: string,
  ): Promise<void>;
  exhaustPendingRetries(paymentId: string): Promise<void>;
}

export interface DueRetryAttemptDto {
  id: string;
  paymentId: string;
  attemptNo: number;
}

export interface PaymentRecordDto {
  id: string;
  customerId: string;
  agentId?: string;
  inquiryId?: string;
  billReference?: string;
  idempotencyKey: string;
  billerCode: string;
  serviceId: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  state: PaymentState;
  billerReference?: string;
  failureReason?: string;
}
