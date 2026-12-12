export const AUDIT_LOGGER_PORT = Symbol("AUDIT_LOGGER_PORT");

export interface AuditLogRecordInput {
  actorId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: unknown;
  newValue?: unknown;
  reason?: string;
  timestamp?: Date;
  payloadHash?: string;
}

/**
 * Shared audit logging contract so modules can record administrative and
 * financial state changes without directly querying another module's tables.
 */
export interface AuditLoggerPort {
  record(entry: AuditLogRecordInput): Promise<void>;
}
