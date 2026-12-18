export type BillerCategory =
  | "ELECTRICITY"
  | "WATER"
  | "MOBILE_TOPUP"
  | "INTERNET";

export type PaymentState =
  | "INITIATED"
  | "FUNDS_HELD"
  | "SENT_TO_BILLER"
  | "COMPLETED"
  | "FAILED"
  | "UNKNOWN"
  | "REFUNDED"
  | "REJECTED";

export interface InputFieldSchemaDto {
  field: string;
  type: string;
  pattern?: string;
  required: boolean;
  label?: string;
}

export interface BillerServiceConfigDto {
  billerId: string;
  billerCode: string;
  billerName: string;
  protocol: string;
  isBillerActive: boolean;
  serviceId: string;
  serviceCode: string;
  serviceName: string;
  category: BillerCategory;
  minAmount: string;
  maxAmount: string;
  inputFields: InputFieldSchemaDto[];
  isServiceActive: boolean;
}

export interface BillerSummaryDto {
  id: string;
  code: string;
  name: string;
  protocol: string;
  isActive: boolean;
  services: BillerServiceConfigDto[];
}

export interface PaymentInputValidationResult {
  valid: boolean;
  serviceConfig: BillerServiceConfigDto;
  errors?: Array<{ field: string; message: string }>;
}

export interface CreateInquiryPayload {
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

export interface PayBillPayload {
  customerId: string;
  walletId: string;
  inquiryId: string;
  agentId?: string;
  agentWalletId?: string;
  billReference: string;
  inputs: Record<string, string>;
}

export interface PaymentResultDto {
  id: string;
  customerId: string;
  idempotencyKey: string;
  billerCode: string;
  serviceId: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  state: PaymentState;
  billerReference?: string;
  failureReason?: string;
  httpStatus?: number;
  createdAt?: string;
}

export interface PaymentApiResponse {
  data: PaymentResultDto;
  httpStatus: number;
}

export interface ProblemDetails {
  type?: string;
  title: string;
  status: number;
  detail: string;
  errorCode?: string;
  path?: string;
  details?: Record<string, unknown>;
}

export interface HealthCheckStatus {
  up: boolean;
  httpStatus?: number;
  lastError?: string;
  checkedAt: string;
}

export interface ReceiptRecord {
  id: string;
  paymentId?: string;
  referenceNumber: string;
  billerCode: string;
  billerName: string;
  serviceName: string;
  category: BillerCategory;
  accountDisplay: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  createdAt: string;
  mode: "Paid" | "Demo";
  status?: PaymentState;
}
