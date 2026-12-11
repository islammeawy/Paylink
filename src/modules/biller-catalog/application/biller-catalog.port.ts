export const BILLER_CATALOG_SERVICE = Symbol("BILLER_CATALOG_SERVICE");

export type BillerCategory =
  | "ELECTRICITY"
  | "WATER"
  | "MOBILE_TOPUP"
  | "INTERNET";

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

export interface ValidatePaymentInputCommand {
  serviceId?: string;
  billerCode?: string;
  serviceCode?: string;
  inputs: Record<string, string>;
  amount?: string;
}

export interface PaymentInputValidationError {
  field: string;
  message: string;
}

export interface PaymentInputValidationResult {
  valid: boolean;
  serviceConfig: BillerServiceConfigDto;
  errors?: PaymentInputValidationError[];
}

/**
 * Public application port exported by BillerCatalogModule
 * for consumption by PaymentProcessing (Student 3) and BillerIntegration (Student 4).
 */
export interface BillerCatalogService {
  listActiveBillers(): Promise<BillerSummaryDto[]>;
  getServiceConfig(serviceId: string): Promise<BillerServiceConfigDto>;
  getServiceConfigByCode(
    billerCode: string,
    serviceCode: string,
  ): Promise<BillerServiceConfigDto>;
  validatePaymentInput(
    command: ValidatePaymentInputCommand,
  ): Promise<PaymentInputValidationResult>;
}
