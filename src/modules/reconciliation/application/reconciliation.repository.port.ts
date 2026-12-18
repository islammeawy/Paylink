import type { ReconciliationReportDto } from "./reconciliation.port";

export const RECONCILIATION_REPOSITORY = Symbol("RECONCILIATION_REPOSITORY");

export interface StoredSettlementRecord {
  billerReference: string;
  externalPaymentId?: string;
  amount: string;
  billerStatus: string;
  paylinkPaymentId?: string;
  matchStatus:
    | "MATCHED"
    | "PAYLINK_ONLY"
    | "BILLER_ONLY"
    | "AMOUNT_MISMATCH"
    | "STATUS_MISMATCH";
  resolutionNotes: string;
}

export interface ObservedReconciliationEventInput {
  eventId: string;
  eventType: string;
  paymentId: string;
  occurredAt: string;
}

export interface ReconciliationRepositoryPort {
  importFile(
    billerCode: string,
    settlementDate: string,
    fileName: string,
    fileHash: string,
    uploadedBy: string,
    records: StoredSettlementRecord[],
  ): Promise<ReconciliationReportDto>;
  recordObservedEvent?(event: ObservedReconciliationEventInput): Promise<boolean>;
}
