import { Module } from "@nestjs/common";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { DatabaseModule } from "./infrastructure/database/database.module";
import { BillerCatalogModule } from "./modules/biller-catalog/biller-catalog.module";

@Module({
  imports: [DatabaseModule, BillerCatalogModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
