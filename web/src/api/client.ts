import type {
  BillInquiryDto,
  BillerSummaryDto,
  CreateInquiryPayload,
  HealthCheckStatus,
  PayBillPayload,
  PaymentApiResponse,
  PaymentInputValidationResult,
  PaymentResultDto,
  ProblemDetails,
} from "../types";

export class ApiProblemError extends Error {
  public readonly problem: ProblemDetails;

  constructor(problem: ProblemDetails) {
    super(problem.detail || problem.title || `Request failed (${problem.status})`);
    this.name = "ApiProblemError";
    this.problem = problem;
  }
}

export const MOCK_BILLERS: BillerSummaryDto[] = [
  {
    id: "mock-biller-aquaco",
    code: "AQUACO",
    name: "AquaCo",
    protocol: "SOAP_XML",
    isActive: true,
    services: [
      {
        billerId: "mock-biller-aquaco",
        billerCode: "AQUACO",
        billerName: "AquaCo",
        protocol: "SOAP_XML",
        isBillerActive: true,
        serviceId: "mock-svc-water",
        serviceCode: "WATER",
        serviceName: "Water Bill Payment",
        category: "WATER",
        minAmount: "5.00",
        maxAmount: "10000.00",
        inputFields: [
          {
            field: "account_number",
            type: "regex",
            pattern: "^[0-9]{8,12}$",
            required: true,
            label: "Water Account Number",
          },
        ],
        isServiceActive: true,
      },
    ],
  },
  {
    id: "mock-biller-electroco",
    code: "ELECTROCO",
    name: "ElectroCo",
    protocol: "REST_JSON",
    isActive: true,
    services: [
      {
        billerId: "mock-biller-electroco",
        billerCode: "ELECTROCO",
        billerName: "ElectroCo",
        protocol: "REST_JSON",
        isBillerActive: true,
        serviceId: "mock-svc-electricity",
        serviceCode: "ELECTRICITY",
        serviceName: "Electricity Bill Payment",
        category: "ELECTRICITY",
        minAmount: "5.00",
        maxAmount: "10000.00",
        inputFields: [
          {
            field: "meter_number",
            type: "regex",
            pattern: "^[0-9]{10}$",
            required: true,
            label: "Meter Number",
          },
        ],
        isServiceActive: true,
      },
    ],
  },
  {
    id: "mock-biller-netco",
    code: "NETCO",
    name: "NetCo",
    protocol: "BATCH_CSV",
    isActive: true,
    services: [
      {
        billerId: "mock-biller-netco",
        billerCode: "NETCO",
        billerName: "NetCo",
        protocol: "BATCH_CSV",
        isBillerActive: true,
        serviceId: "mock-svc-internet",
        serviceCode: "INTERNET",
        serviceName: "Home Internet Bill",
        category: "INTERNET",
        minAmount: "50.00",
        maxAmount: "2000.00",
        inputFields: [
          {
            field: "landline_number",
            type: "regex",
            pattern: "^0[0-9]{8,9}$",
            required: true,
            label: "Landline Number",
          },
          {
            field: "subscriber_name",
            type: "string",
            required: false,
            label: "Subscriber Name",
          },
        ],
        isServiceActive: true,
      },
    ],
  },
  {
    id: "mock-biller-topupnet",
    code: "TOPUPNET",
    name: "TopUpNet",
    protocol: "ASYNC_REST_WEBHOOK",
    isActive: true,
    services: [
      {
        billerId: "mock-biller-topupnet",
        billerCode: "TOPUPNET",
        billerName: "TopUpNet",
        protocol: "ASYNC_REST_WEBHOOK",
        isBillerActive: true,
        serviceId: "mock-svc-mobile-topup",
        serviceCode: "MOBILE_TOPUP",
        serviceName: "Mobile Top-Up",
        category: "MOBILE_TOPUP",
        minAmount: "5.00",
        maxAmount: "1000.00",
        inputFields: [
          {
            field: "phone_number",
            type: "regex",
            pattern: "^01[0125][0-9]{8}$",
            required: true,
            label: "Mobile Number",
          },
        ],
        isServiceActive: true,
      },
    ],
  },
];

function parseProblemDetails(status: number, statusText: string, rawBody: string): ProblemDetails {
  if (rawBody.trim()) {
    try {
      const parsed = JSON.parse(rawBody) as Partial<ProblemDetails> & { message?: string };
      return {
        type: parsed.type,
        title: parsed.title ?? statusText ?? "Request Failed",
        status: parsed.status ?? status,
        detail: parsed.detail ?? parsed.message ?? (statusText || `HTTP ${status}`),
        errorCode: parsed.errorCode,
        path: parsed.path,
        details: parsed.details,
      };
    } catch {
      return {
        title: statusText || "Service Error",
        status,
        detail: rawBody,
      };
    }
  }
  return {
    title: statusText || "Service Error",
    status,
    detail: `Request failed with status ${status}`,
  };
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
): Promise<{ data: T; httpStatus: number }> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        "content-type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiProblemError({
      title: "Connection Error",
      status: 0,
      detail: "Unable to connect to PayLink right now. Please check your connection and try again.",
      path,
    });
  }

  const rawBody = await response.text();
  if (!response.ok) {
    throw new ApiProblemError(
      parseProblemDetails(response.status, response.statusText, rawBody),
    );
  }

  return {
    data: (rawBody ? JSON.parse(rawBody) : {}) as T,
    httpStatus: response.status,
  };
}

export const paylinkApi = {
  async checkHealth(): Promise<HealthCheckStatus> {
    const checkedAt = new Date().toISOString();
    try {
      const response = await fetch("/health");
      if (!response.ok) {
        return {
          up: false,
          httpStatus: response.status,
          lastError: `Service unavailable (${response.status})`,
          checkedAt,
        };
      }
      return {
        up: true,
        httpStatus: response.status,
        checkedAt,
      };
    } catch {
      return {
        up: false,
        lastError: "Offline",
        checkedAt,
      };
    }
  },

  async listBillers(mockMode: boolean): Promise<BillerSummaryDto[]> {
    if (mockMode) {
      return MOCK_BILLERS;
    }
    const res = await requestJson<BillerSummaryDto[]>("/api/v1/billers");
    return res.data;
  },

  async validateInquiry(
    mockMode: boolean,
    serviceId: string,
    inputs: Record<string, string>,
    amount?: string,
  ): Promise<PaymentInputValidationResult> {
    if (mockMode) {
      const serviceConfig = MOCK_BILLERS.flatMap((b) => b.services).find(
        (s) => s.serviceId === serviceId,
      );
      if (!serviceConfig) {
        throw new ApiProblemError({
          title: "Service Not Found",
          status: 404,
          detail: "The selected biller service could not be found.",
        });
      }

      const errors: Array<{ field: string; message: string }> = [];
      for (const schema of serviceConfig.inputFields) {
        const value = (inputs[schema.field] ?? "").trim();
        if (schema.required && !value) {
          errors.push({
            field: schema.field,
            message: `Please enter your ${(schema.label ?? schema.field).toLowerCase()}.`,
          });
        } else if (value && schema.pattern && !new RegExp(schema.pattern).test(value)) {
          errors.push({
            field: schema.field,
            message: `Please check the format of your ${(schema.label ?? schema.field).toLowerCase()}.`,
          });
        }
      }

      if (amount !== undefined && amount !== "") {
        const num = Number(amount);
        if (
          !Number.isFinite(num) ||
          num < Number(serviceConfig.minAmount) ||
          num > Number(serviceConfig.maxAmount)
        ) {
          errors.push({
            field: "amount",
            message: `Amount must be between ${serviceConfig.minAmount} and ${serviceConfig.maxAmount} EGP.`,
          });
        }
      }
      return { valid: errors.length === 0, serviceConfig, errors };
    }

    const res = await requestJson<PaymentInputValidationResult>(
      `/api/v1/billers/services/${encodeURIComponent(serviceId)}/validate`,
      {
        method: "POST",
        body: JSON.stringify({
          inputs,
          ...(amount !== undefined && amount.trim() !== "" ? { amount: amount.trim() } : {}),
        }),
      },
    );
    return res.data;
  },

  async createInquiry(
    mockMode: boolean,
    payload: CreateInquiryPayload,
  ): Promise<BillInquiryDto> {
    if (mockMode) {
      const biller = MOCK_BILLERS.find(
        (b) => b.code.toUpperCase() === payload.billerCode.toUpperCase(),
      );
      const svc = biller?.services.find(
        (s) => s.serviceCode.toUpperCase() === payload.serviceCode.toUpperCase(),
      );
      if (!biller || !svc) {
        throw new ApiProblemError({
          title: "Service Not Found",
          status: 404,
          detail: "The selected biller service could not be found.",
        });
      }
      const billNum = Number(payload.amount ?? "150.00");
      let fee = 2.5;
      if (svc.category === "MOBILE_TOPUP") {
        fee = Math.max(1.0, Math.round(billNum * 1.5) / 100);
      } else if (svc.category === "INTERNET") {
        fee = billNum <= 200 ? 2.0 : 4.0;
      }
      return {
        id: `mock-inq-${Date.now()}`,
        customerId: payload.customerId,
        billerCode: biller.code,
        serviceId: svc.serviceId,
        serviceCode: svc.serviceCode,
        billReference: payload.billReference,
        billAmount: billNum.toFixed(2),
        feeAmount: fee.toFixed(2),
        totalAmount: (billNum + fee).toFixed(2),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      };
    }

    const res = await requestJson<BillInquiryDto>("/api/v1/inquiries", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async submitPayment(
    idempotencyKey: string,
    payload: PayBillPayload,
  ): Promise<PaymentApiResponse> {
    const res = await requestJson<PaymentResultDto>("/api/v1/payments", {
      method: "POST",
      headers: {
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(payload),
    });

    return {
      data: res.data,
      httpStatus: res.httpStatus,
    };
  },

  async getPayment(paymentId: string): Promise<PaymentResultDto> {
    const res = await requestJson<PaymentResultDto>(
      `/api/v1/payments/${encodeURIComponent(paymentId.trim())}`,
    );
    return res.data;
  },
};
