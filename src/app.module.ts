import { Module } from "@nestjs/common";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { DatabaseModule } from "./infrastructure/database/database.module";
import { BillerCatalogModule } from "./modules/biller-catalog/biller-catalog.module";
import { FeesCommissionsModule } from "./modules/fees-commissions/fees-commissions.module";
import { FraudChecksModule } from "./modules/fraud-checks/fraud-checks.module";

@Module({
  imports: [
    DatabaseModule,
    BillerCatalogModule,
    FeesCommissionsModule,
    FraudChecksModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
