import { Module } from "@nestjs/common";
import { DatabaseModule } from "../../infrastructure/database/database.module";
import { PaymentProcessingModule } from "../payment-processing/payment-processing.module";
import {
  RECONCILIATION_REPOSITORY,
  RECONCILIATION_SERVICE,
  ReconciliationServiceImpl,
} from "./application";
import { PrismaReconciliationRepository } from "./infrastructure";
import { ReconciliationController } from "./api/reconciliation.controller";

@Module({
  imports: [DatabaseModule, PaymentProcessingModule],
  controllers: [ReconciliationController],
  providers: [
    PrismaReconciliationRepository,
    {
      provide: RECONCILIATION_REPOSITORY,
      useExisting: PrismaReconciliationRepository,
    },
    ReconciliationServiceImpl,
    {
      provide: RECONCILIATION_SERVICE,
      useExisting: ReconciliationServiceImpl,
    },
  ],
  exports: [RECONCILIATION_SERVICE],
})
export class ReconciliationModule {}
