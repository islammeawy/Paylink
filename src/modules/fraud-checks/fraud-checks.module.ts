import { Module } from "@nestjs/common";
import { ConsoleAuditLogger } from "../../infrastructure/audit/console-audit-logger";
import { AUDIT_LOGGER_PORT } from "../../shared/audit";
import { AdminFraudChecksController } from "./api/admin-fraud-checks.controller";
import {
  FRAUD_CHECKER,
  FRAUD_CHECKS_REPOSITORY,
  FraudChecksServiceImpl,
} from "./application";
import { PrismaFraudChecksRepository } from "./infrastructure";

@Module({
  controllers: [AdminFraudChecksController],
  providers: [
    PrismaFraudChecksRepository,
    {
      provide: FRAUD_CHECKS_REPOSITORY,
      useExisting: PrismaFraudChecksRepository,
    },
    // TODO(audit): Swap ConsoleAuditLogger for the shared transactional Prisma AuditLogger
    // once Students 1 and 4 add the shared `audit_logs` table.
    ConsoleAuditLogger,
    {
      provide: AUDIT_LOGGER_PORT,
      useExisting: ConsoleAuditLogger,
    },
    FraudChecksServiceImpl,
    {
      provide: FRAUD_CHECKER,
      useExisting: FraudChecksServiceImpl,
    },
  ],
  exports: [FRAUD_CHECKER],
})
export class FraudChecksModule {}
