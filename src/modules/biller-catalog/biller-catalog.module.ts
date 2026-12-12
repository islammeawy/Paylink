import { Module } from "@nestjs/common";
import { PrismaAuditLogger } from "../../infrastructure/audit/prisma-audit-logger";
import { AUDIT_LOGGER_PORT } from "../../shared/audit";
import { AdminBillerCatalogController } from "./api/admin-biller-catalog.controller";
import { BillerCatalogController } from "./api/biller-catalog.controller";
import {
  BILLER_CATALOG_REPOSITORY,
  BILLER_CATALOG_SERVICE,
  BillerCatalogServiceImpl,
} from "./application";
import { PrismaBillerCatalogRepository } from "./infrastructure";

@Module({
  controllers: [BillerCatalogController, AdminBillerCatalogController],
  providers: [
    PrismaBillerCatalogRepository,
    {
      provide: BILLER_CATALOG_REPOSITORY,
      useExisting: PrismaBillerCatalogRepository,
    },
    PrismaAuditLogger,
    {
      provide: AUDIT_LOGGER_PORT,
      useExisting: PrismaAuditLogger,
    },
    BillerCatalogServiceImpl,
    {
      provide: BILLER_CATALOG_SERVICE,
      useExisting: BillerCatalogServiceImpl,
    },
  ],
  exports: [BILLER_CATALOG_SERVICE],
})
export class BillerCatalogModule {}
