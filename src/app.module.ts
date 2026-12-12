import { Module } from "@nestjs/common";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { DatabaseModule } from "./infrastructure/database/database.module";
import { AccountsWalletModule } from "./modules/accounts-wallet/accounts-wallet.module";
import { BillerCatalogModule } from "./modules/biller-catalog/biller-catalog.module";
import { FeesCommissionsModule } from "./modules/fees-commissions/fees-commissions.module";
import { FraudChecksModule } from "./modules/fraud-checks/fraud-checks.module";
import { PaymentProcessingModule } from "./modules/payment-processing/payment-processing.module";

@Module({
  imports: [
    DatabaseModule,
    BillerCatalogModule,
    FeesCommissionsModule,
    FraudChecksModule,
    AccountsWalletModule,
    PaymentProcessingModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
