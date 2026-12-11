import { Module } from "@nestjs/common";
import { ConsoleAuditLogger } from "../../infrastructure/audit/console-audit-logger";
import { AUDIT_LOGGER_PORT } from "../../shared/audit";
import { AdminFeesCommissionsController } from "./api/admin-fees-commissions.controller";
import {
  FEE_CALCULATOR,
  FEES_COMMISSIONS_REPOSITORY,
  FeesCommissionsServiceImpl,
} from "./application";
import { PrismaFeesCommissionsRepository } from "./infrastructure";

@Module({
  controllers: [AdminFeesCommissionsController],
  providers: [
    PrismaFeesCommissionsRepository,
    {
      provide: FEES_COMMISSIONS_REPOSITORY,
      useExisting: PrismaFeesCommissionsRepository,
    },
    // TODO(audit): Swap ConsoleAuditLogger for the shared transactional Prisma AuditLogger
    // once Students 1 and 4 add the shared `audit_logs` table.
    ConsoleAuditLogger,
    {
      provide: AUDIT_LOGGER_PORT,
      useExisting: ConsoleAuditLogger,
    },
    FeesCommissionsServiceImpl,
    {
      provide: FEE_CALCULATOR,
      useExisting: FeesCommissionsServiceImpl,
    },
  ],
  exports: [FEE_CALCULATOR],
})
export class FeesCommissionsModule {}
