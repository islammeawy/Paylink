import { createHash } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { ValidationError } from "../../../shared/errors";
import { PAYMENT_SERVICE, type PaymentService } from "../../payment-processing/application/payment.port";
import { SettlementMatcher } from "../domain";
import {
  RECONCILIATION_REPOSITORY,
  type ReconciliationRepositoryPort,
  type StoredSettlementRecord,
} from "./reconciliation.repository.port";
import type {
  ImportSettlementCommand,
  ReconciliationReportDto,
  ReconciliationService,
  SettlementRecordInput,
} from "./reconciliation.port";

@Injectable()
export class ReconciliationServiceImpl implements ReconciliationService {
  constructor(
    @Inject(RECONCILIATION_REPOSITORY)
    private readonly repository: ReconciliationRepositoryPort,
    @Inject(PAYMENT_SERVICE)
    private readonly payments: PaymentService,
  ) {}

  async importSettlement(
    command: ImportSettlementCommand,
  ): Promise<ReconciliationReportDto> {
    if (!command.billerCode.trim()) {
      throw new ValidationError("Biller code is required", "SETTLEMENT_BILLER_REQUIRED");
    }
    if (!command.records.length && !command.fileContent.trim()) {
      throw new ValidationError("Settlement file is empty", "SETTLEMENT_FILE_EMPTY");
    }

    const records = command.records.length
      ? command.records
      : this.parseCsv(command.fileContent);
    const stored: StoredSettlementRecord[] = [];

    for (const record of records) {
      const paylink = await this.payments.findByBillerReference(
        command.billerCode,
        record.billerReference,
      );

      const match = SettlementMatcher.match({
        billerReference: record.billerReference,
        billerAmount: record.amount,
        billerStatus: record.billerStatus,
        paylinkPaymentId: paylink?.id,
        paylinkAmount: paylink?.totalAmount,
        paylinkStatus: paylink?.state,
      });

      stored.push({
        billerReference: record.billerReference,
        externalPaymentId: record.externalPaymentId,
        amount: record.amount,
        billerStatus: record.billerStatus,
        paylinkPaymentId: match.paylinkPaymentId,
        matchStatus: match.status,
        resolutionNotes: match.notes,
      });

      if (
        paylink &&
        paylink.state === "UNKNOWN" &&
        record.billerStatus.toUpperCase() === "CONFIRMED"
      ) {
        await this.payments.resolveUnknown(
          paylink.id,
          "CONFIRMED",
          record.billerReference,
        );
      } else if (
        paylink &&
        paylink.state === "UNKNOWN" &&
        ["REFUSED", "FAILED", "NOT_FOUND", "NO_PAYMENT"].includes(
          record.billerStatus.toUpperCase(),
        )
      ) {
        await this.payments.resolveUnknown(
          paylink.id,
          "REFUSED",
          record.billerReference,
          `Settlement proves no successful payment: ${record.billerStatus}`,
        );
      }
    }

    const fileHash = createHash("sha256")
      .update(command.fileContent || JSON.stringify(records))
      .digest("hex");

    return this.repository.importFile(
      command.billerCode,
      command.settlementDate,
      command.fileName,
      fileHash,
      command.uploadedBy,
      stored,
    );
  }

  parseCsv(fileContent: string): SettlementRecordInput[] {
    const lines = fileContent
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      return [];
    }

    const headers = this.parseCsvLine(lines[0]).map((header) =>
      header.trim().toLowerCase(),
    );
    return lines.slice(1).map((line) => {
      const values = this.parseCsvLine(line);
      const row = Object.fromEntries(
        headers.map((header, index) => [header, values[index]?.trim() ?? ""]),
      );
      return {
        billerReference:
          row.biller_reference ?? row.billerreference ?? row.reference ?? "",
        externalPaymentId:
          row.external_payment_id ?? row.externalpaymentid ?? row.payment_id,
        amount: row.amount ?? "0",
        billerStatus:
          row.biller_status ??
          row.billerstatus ??
          row.status ??
          "UNKNOWN",
      };
    });
  }

  private parseCsvLine(line: string): string[] {
    const values: string[] = [];
    let value = "";
    let quoted = false;

    for (let index = 0; index < line.length; index++) {
      const character = line[index];
      if (character === '"') {
        quoted = !quoted;
      } else if (character === "," && !quoted) {
        values.push(value);
        value = "";
      } else {
        value += character;
      }
    }
    values.push(value);
    return values;
  }
}
