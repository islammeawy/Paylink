import { Injectable } from "@nestjs/common";
import type {
  AuditLogRecordInput,
  AuditLoggerPort,
} from "../../shared/audit";

/**
 * Structured stdout audit logger used until the shared PostgreSQL `audit_logs`
 * table and transactional repository adapter are added by Students 1 and 4.
 */
@Injectable()
export class ConsoleAuditLogger implements AuditLoggerPort {
  async record(entry: AuditLogRecordInput): Promise<void> {
    console.info(
      JSON.stringify({
        level: "AUDIT",
        timestamp: (entry.timestamp ?? new Date()).toISOString(),
        actorId: entry.actorId,
        actorRole: entry.actorRole,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        ...(entry.oldValue !== undefined ? { oldValue: entry.oldValue } : {}),
        ...(entry.newValue !== undefined ? { newValue: entry.newValue } : {}),
        ...(entry.reason !== undefined ? { reason: entry.reason } : {}),
      }),
    );
  }
}
