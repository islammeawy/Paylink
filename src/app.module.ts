import { Module } from "@nestjs/common";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { DatabaseModule } from "./infrastructure/database/database.module";
import { MessagingModule } from "./infrastructure/messaging";
import { AccountsWalletModule } from "./modules/accounts-wallet/accounts-wallet.module";
import { BillerCatalogModule } from "./modules/biller-catalog/biller-catalog.module";
import { FeesCommissionsModule } from "./modules/fees-commissions/fees-commissions.module";
import { FraudChecksModule } from "./modules/fraud-checks/fraud-checks.module";
import { PaymentProcessingModule } from "./modules/payment-processing/payment-processing.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { ReconciliationModule } from "./modules/reconciliation/reconciliation.module";

@Module({
  imports: [
    DatabaseModule,
    MessagingModule,
    BillerCatalogModule,
    FeesCommissionsModule,
    FraudChecksModule,
    AccountsWalletModule,
    PaymentProcessingModule,
    NotificationsModule,
    ReconciliationModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
