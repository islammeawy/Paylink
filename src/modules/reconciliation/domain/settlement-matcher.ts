import { Money } from "../../../shared/money";

export type SettlementMatchStatus =
  | "MATCHED"
  | "PAYLINK_ONLY"
  | "BILLER_ONLY"
  | "AMOUNT_MISMATCH"
  | "STATUS_MISMATCH";

export interface SettlementMatchInput {
  billerReference: string;
  billerAmount: string;
  billerStatus: string;
  paylinkPaymentId?: string;
  paylinkAmount?: string;
  paylinkStatus?: string;
}

export interface SettlementMatchResult {
  status: SettlementMatchStatus;
  paylinkPaymentId?: string;
  notes: string;
}

export class SettlementMatcher {
  static match(input: SettlementMatchInput): SettlementMatchResult {
    if (!input.paylinkPaymentId) {
      return {
        status: "BILLER_ONLY",
        notes: "Biller record has no matching PayLink payment",
      };
    }

    if (!input.paylinkAmount || !input.paylinkStatus) {
      return {
        status: "PAYLINK_ONLY",
        paylinkPaymentId: input.paylinkPaymentId,
        notes: "Incomplete PayLink settlement comparison",
      };
    }

    if (!Money.of(input.billerAmount).equals(Money.of(input.paylinkAmount))) {
      return {
        status: "AMOUNT_MISMATCH",
        paylinkPaymentId: input.paylinkPaymentId,
        notes: "Settlement amount differs from PayLink amount",
      };
    }

    const normalizedBiller = input.billerStatus.trim().toUpperCase();
    const normalizedPaylink = input.paylinkStatus.trim().toUpperCase();
    if (
      normalizedBiller !== normalizedPaylink &&
      !(normalizedBiller === "CONFIRMED" && normalizedPaylink === "COMPLETED")
    ) {
      return {
        status: "STATUS_MISMATCH",
        paylinkPaymentId: input.paylinkPaymentId,
        notes: "Settlement status differs from PayLink status",
      };
    }

    return {
      status: "MATCHED",
      paylinkPaymentId: input.paylinkPaymentId,
      notes: "Settlement record matched",
    };
  }
}
