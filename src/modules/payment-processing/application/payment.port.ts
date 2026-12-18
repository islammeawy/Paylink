import type { PaymentState } from "../domain";

export const PAYMENT_SERVICE = Symbol("PAYMENT_SERVICE");

export interface PayBillCommand {
  customerId: string;
  walletId: string;
  inquiryId: string;
  idempotencyKey: string;
  agentId?: string;
  agentWalletId?: string;
  billReference: string;
  inputs: Record<string, string>;
}

export interface PaymentDto {
  id: string;
  customerId: string;
  inquiryId?: string;
  idempotencyKey: string;
  billerCode: string;
  serviceId: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  state: PaymentState;
  billerReference?: string;
  failureReason?: string;
  httpStatus: 200 | 202 | 422;
  message?: string;
}

export interface CreateInquiryCommand {
  customerId: string;
  billerCode: string;
  serviceCode: string;
  billReference: string;
  inputs: Record<string, string>;
  amount?: string;
}

export interface BillInquiryDto {
  id: string;
  customerId: string;
  billerCode: string;
  serviceId: string;
  serviceCode: string;
  billReference: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  expiresAt: string;
}

export interface PaymentService {
  createInquiry(command: CreateInquiryCommand): Promise<BillInquiryDto>;
  getInquiry(inquiryId: string): Promise<BillInquiryDto>;
  pay(command: PayBillCommand): Promise<PaymentDto>;
  getPayment(paymentId: string): Promise<PaymentDto>;
  resolveUnknown(
    paymentId: string,
    outcome: "CONFIRMED" | "REFUSED",
    billerReference?: string,
    reason?: string,
  ): Promise<PaymentDto>;
  handleBillerCallback(
    billerCode: string,
    callbackKey: string,
    payload: unknown,
  ): Promise<{ duplicate: boolean; payment?: PaymentDto }>;
  findByBillerReference(
    billerCode: string,
    billerReference: string,
  ): Promise<PaymentDto | null>;
  getUnknownRetryDelays(): Promise<number[]>;
  setUnknownRetryDelays(delays: number[], actorId: string): Promise<number[]>;
  processDueRetries(now?: Date, limit?: number): Promise<number>;
}
