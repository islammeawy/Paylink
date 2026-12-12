import { Module } from "@nestjs/common";
import { PrismaAuditLogger } from "../../infrastructure/audit/prisma-audit-logger";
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
    PrismaAuditLogger,
    {
      provide: AUDIT_LOGGER_PORT,
      useExisting: PrismaAuditLogger,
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
