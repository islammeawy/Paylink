import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type {
  AuditLogRecordInput,
  AuditLoggerPort,
} from "../../shared/audit";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class PrismaAuditLogger implements AuditLoggerPort {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
  ) {}

  async record(entry: AuditLogRecordInput): Promise<void> {
    const timestamp = entry.timestamp ?? new Date();
    const payloadHash =
      entry.payloadHash ??
      createHash("sha256")
        .update(
          JSON.stringify({
            actorId: entry.actorId,
            actorRole: entry.actorRole,
            action: entry.action,
            entityType: entry.entityType,
            entityId: entry.entityId,
            oldValue: entry.oldValue,
            newValue: entry.newValue,
            reason: entry.reason,
          }),
        )
        .digest("hex");

    await this.prisma.auditLog.create({
      data: {
        id: randomUUID(),
        actorId: entry.actorId,
        actorRole: entry.actorRole,
        action: entry.action,
        targetEntity: entry.entityType,
        referenceId: entry.entityId,
        oldValue: entry.oldValue === undefined
          ? undefined
          : JSON.parse(JSON.stringify(entry.oldValue)) as Prisma.InputJsonValue,
        newValue: entry.newValue === undefined
          ? undefined
          : JSON.parse(JSON.stringify(entry.newValue)) as Prisma.InputJsonValue,
        reason: entry.reason ?? "Audit event",
        payloadHash,
        createdAt: timestamp,
      },
    });
  }
}
