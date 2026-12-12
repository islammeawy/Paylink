import { Module } from "@nestjs/common";
import { DatabaseModule } from "../../infrastructure/database/database.module";
import { AccountsWalletModule } from "../accounts-wallet/accounts-wallet.module";
import { BillerCatalogModule } from "../biller-catalog/biller-catalog.module";
import { BillerIntegrationModule } from "../biller-integration/biller-integration.module";
import { FeesCommissionsModule } from "../fees-commissions/fees-commissions.module";
import { FraudChecksModule } from "../fraud-checks/fraud-checks.module";
import {
  PAYMENT_REPOSITORY,
  PAYMENT_SERVICE,
  PaymentServiceImpl,
} from "./application";
import { PrismaPaymentRepository } from "./infrastructure";
import { PaymentController } from "./api/payment.controller";

@Module({
  controllers: [PaymentController],
  imports: [
    DatabaseModule,
    AccountsWalletModule,
    BillerCatalogModule,
    FeesCommissionsModule,
    FraudChecksModule,
    BillerIntegrationModule,
  ],
  providers: [
    PrismaPaymentRepository,
    {
      provide: PAYMENT_REPOSITORY,
      useExisting: PrismaPaymentRepository,
    },
    PaymentServiceImpl,
    {
      provide: PAYMENT_SERVICE,
      useExisting: PaymentServiceImpl,
    },
  ],
  exports: [PAYMENT_SERVICE],
})
export class PaymentProcessingModule {}
