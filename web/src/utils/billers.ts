import type {
  BillerCategory,
  BillerSummaryDto,
  InputFieldSchemaDto,
  ReceiptRecord,
} from "../types";

const ACTIVITY_STORAGE_KEY = "paylink_recent_activity_v1";

export function getBillerMeta(code: string, category?: BillerCategory): {
  tagline: string;
  accentBg: string;
  accentText: string;
  badgeBg: string;
  categoryLabel: string;
} {
  const upper = code.toUpperCase();
  if (upper === "AQUACO" || category === "WATER") {
    return {
      tagline: "Pay monthly municipal water bills",
      accentBg: "bg-sky-50",
      accentText: "text-sky-600",
      badgeBg: "bg-sky-100 text-sky-700",
      categoryLabel: "Water",
    };
  }
  if (upper === "ELECTROCO" || category === "ELECTRICITY") {
    return {
      tagline: "Instant electricity meter payments",
      accentBg: "bg-amber-50",
      accentText: "text-amber-600",
      badgeBg: "bg-amber-100 text-amber-700",
      categoryLabel: "Electricity",
    };
  }
  if (upper === "NETCO" || category === "INTERNET") {
    return {
      tagline: "Renew home fiber & DSL plans",
      accentBg: "bg-indigo-50",
      accentText: "text-indigo-600",
      badgeBg: "bg-indigo-100 text-indigo-700",
      categoryLabel: "Internet",
    };
  }
  return {
    tagline: "Recharge prepaid mobile lines",
    accentBg: "bg-emerald-50",
    accentText: "text-emerald-600",
    badgeBg: "bg-emerald-100 text-emerald-700",
    categoryLabel: "Mobile Top-Up",
  };
}

export function getFriendlyFieldLabel(schema: InputFieldSchemaDto): string {
  if (schema.label) return schema.label;
  return schema.field
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function getCleanPlaceholder(schema: InputFieldSchemaDto): string {
  const key = schema.field.toLowerCase();
  if (key.includes("meter")) return "e.g., 1234567890";
  if (key.includes("account")) return "e.g., 12345678";
  if (key.includes("landline")) return "e.g., 0212345678";
  if (key.includes("phone") || key.includes("mobile")) return "e.g., 01012345678";
  if (key.includes("subscriber") || key.includes("name")) return "e.g., Ahmed Hassan (optional)";
  return schema.required ? "Enter value" : "Optional";
}

export function getFriendlyHint(schema: InputFieldSchemaDto): string {
  const key = schema.field.toLowerCase();
  if (key.includes("meter")) return "10-digit electricity meter number";
  if (key.includes("account")) return "8 to 12-digit customer account number";
  if (key.includes("landline")) return "Landline starting with 0 (9 to 10 digits)";
  if (key.includes("phone") || key.includes("mobile")) {
    return "11-digit Egyptian mobile number (010, 011, 012, or 015)";
  }
  if (key.includes("subscriber") || key.includes("name")) {
    return "Optional name on the internet subscription";
  }
  return schema.required ? "Required" : "Optional";
}

export function getFriendlyValidationMessage(schema: InputFieldSchemaDto): string {
  const label = getFriendlyFieldLabel(schema).toLowerCase();
  const key = schema.field.toLowerCase();
  if (key.includes("meter")) return "Please enter a valid 10-digit meter number.";
  if (key.includes("account")) return "Please enter an 8 to 12-digit account number.";
  if (key.includes("landline")) {
    return "Please enter a valid landline starting with 0 (9 to 10 digits).";
  }
  if (key.includes("phone") || key.includes("mobile")) {
    return "Please enter a valid 11-digit mobile number (010, 011, 012, or 015).";
  }
  return `Please enter a valid ${label}.`;
}

export function getPrimaryInputDisplay(
  inputs: Record<string, string>,
  fields: InputFieldSchemaDto[],
): string {
  const primaryField = fields.find((f) => f.required) ?? fields[0];
  const raw = primaryField ? (inputs[primaryField.field] ?? "").trim() : "";
  if (!raw) return "Account";
  if (raw.length <= 4) return raw;
  return `•••• ${raw.slice(-4)}`;
}

export function getPrimaryInputRaw(
  inputs: Record<string, string>,
  fields: InputFieldSchemaDto[],
): string {
  const primaryField = fields.find((f) => f.required) ?? fields[0];
  return primaryField ? (inputs[primaryField.field] ?? "").trim() : "";
}

/**
 * Estimates service fee using PayLink's exact fee rules:
 * - Electricity / Water: 2.50 EGP
 * - Mobile top-up: 1.5% (ROUND_HALF_UP), min 1.00 EGP
 * - Internet: 2.00 EGP up to 200.00 EGP; 4.00 EGP above 200.00 EGP
 */
export function estimateFee(category: BillerCategory, billAmountStr: string): {
  bill: string;
  fee: string;
  total: string;
} {
  const amount = Number(billAmountStr);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { bill: "0.00", fee: "0.00", total: "0.00" };
  }

  let fee = 0;
  if (category === "ELECTRICITY" || category === "WATER") {
    fee = 2.5;
  } else if (category === "MOBILE_TOPUP") {
    const pct = Math.round(amount * 1.5) / 100;
    fee = Math.max(1.0, pct);
  } else if (category === "INTERNET") {
    fee = amount <= 200 ? 2.0 : 4.0;
  }

  const total = amount + fee;
  return {
    bill: amount.toFixed(2),
    fee: fee.toFixed(2),
    total: total.toFixed(2),
  };
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `pl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createReceiptReference(billerCode: string): string {
  const short = billerCode.slice(0, 3).toUpperCase();
  const num = Math.floor(100000 + Math.random() * 900000);
  return `PL-${short}-${num}`;
}

function receiptsKey(accountId: string): string {
  return `${ACTIVITY_STORAGE_KEY}_${accountId}`;
}

export function loadReceipts(accountId: string): ReceiptRecord[] {
  try {
    const raw = localStorage.getItem(receiptsKey(accountId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ReceiptRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveReceipt(accountId: string, receipt: ReceiptRecord): ReceiptRecord[] {
  const existing = loadReceipts(accountId);
  const updated = [receipt, ...existing].slice(0, 50);
  try {
    localStorage.setItem(receiptsKey(accountId), JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function clearReceipts(accountId: string): ReceiptRecord[] {
  try {
    localStorage.removeItem(receiptsKey(accountId));
  } catch {
    // Ignore storage errors
  }
  return [];
}

export function sortBillersForConsumer(billers: BillerSummaryDto[]): BillerSummaryDto[] {
  const order = ["AQUACO", "ELECTROCO", "NETCO", "TOPUPNET"];
  return [...billers].sort((a, b) => {
    const idxA = order.indexOf(a.code.toUpperCase());
    const idxB = order.indexOf(b.code.toUpperCase());
    const rankA = idxA === -1 ? 99 : idxA;
    const rankB = idxB === -1 ? 99 : idxB;
    return rankA - rankB;
  });
}
