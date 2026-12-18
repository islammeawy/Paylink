import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../../infrastructure/database/prisma.service";
import { ConflictError } from "../../../shared/errors";
import type {
  ObservedReconciliationEventInput,
  ReconciliationReportDto,
  ReconciliationRepositoryPort,
  StoredSettlementRecord,
} from "../application";

@Injectable()
export class PrismaReconciliationRepository implements ReconciliationRepositoryPort {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
  ) {}

  async importFile(
    billerCode: string,
    settlementDate: string,
    fileName: string,
    fileHash: string,
    uploadedBy: string,
    records: StoredSettlementRecord[],
  ): Promise<ReconciliationReportDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const file = await tx.settlementFile.create({
          data: {
            id: randomUUID(),
            billerCode,
            settlementDate: new Date(settlementDate),
            fileName,
            fileHash,
            uploadedBy,
            status: "PROCESSING",
            totalRecords: records.length,
          },
        });

        await tx.settlementRecord.createMany({
          data: records.map((record) => ({
            id: randomUUID(),
            settlementFileId: file.id,
            billerReference: record.billerReference,
            externalPaymentId: record.externalPaymentId,
            amount: new Prisma.Decimal(record.amount),
            billerStatus: record.billerStatus,
            paylinkPaymentId: record.paylinkPaymentId,
            matchStatus: record.matchStatus,
            resolutionNotes: record.resolutionNotes,
            reconciledAt: new Date(),
          })),
        });

        await tx.settlementFile.update({
          where: { id: file.id },
          data: { status: "COMPLETED", completedAt: new Date() },
        });

        const counts = {
          matched: records.filter((record) => record.matchStatus === "MATCHED").length,
          paylinkOnly: records.filter((record) => record.matchStatus === "PAYLINK_ONLY").length,
          billerOnly: records.filter((record) => record.matchStatus === "BILLER_ONLY").length,
          amountMismatch: records.filter((record) => record.matchStatus === "AMOUNT_MISMATCH").length,
          statusMismatch: records.filter((record) => record.matchStatus === "STATUS_MISMATCH").length,
        };

        return {
          settlementFileId: file.id,
          status: "COMPLETED",
          totalRecords: records.length,
          ...counts,
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictError(
          "This settlement file was already imported",
          "SETTLEMENT_FILE_DUPLICATE",
          { billerCode, settlementDate, fileHash },
        );
      }
      throw error;
    }
  }

  /**
   * Persists observed payment lifecycle events idempotently in `system_configs`
   * so broker deduplication survives process restarts without extra migrations.
   */
  async recordObservedEvent(
    event: ObservedReconciliationEventInput,
  ): Promise<boolean> {
    try {
      await this.prisma.systemConfig.create({
        data: {
          key: `reconciliation.observed_event:${event.eventId}`,
          value: JSON.stringify(event),
          description: "Observed payment lifecycle event for reconciliation",
          updatedBy: "broker-reconciliation-consumer",
        },
      });
      return true;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return false;
      }
      throw error;
    }
  }
}
