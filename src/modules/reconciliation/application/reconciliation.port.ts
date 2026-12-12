export const RECONCILIATION_SERVICE = Symbol("RECONCILIATION_SERVICE");

export interface SettlementRecordInput {
  billerReference: string;
  externalPaymentId?: string;
  amount: string;
  billerStatus: string;
}

export interface ImportSettlementCommand {
  billerCode: string;
  settlementDate: string;
  fileName: string;
  fileContent: string;
  uploadedBy: string;
  records: SettlementRecordInput[];
}

export interface ReconciliationReportDto {
  settlementFileId: string;
  status: "COMPLETED";
  totalRecords: number;
  matched: number;
  paylinkOnly: number;
  billerOnly: number;
  amountMismatch: number;
  statusMismatch: number;
}

export interface ReconciliationService {
  importSettlement(command: ImportSettlementCommand): Promise<ReconciliationReportDto>;
  parseCsv(fileContent: string): SettlementRecordInput[];
}
