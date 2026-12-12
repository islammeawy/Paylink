import { Module } from "@nestjs/common";
import { PrismaAuditLogger } from "../../infrastructure/audit/prisma-audit-logger";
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
    PrismaAuditLogger,
    {
      provide: AUDIT_LOGGER_PORT,
      useExisting: PrismaAuditLogger,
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
