import { Module } from "@nestjs/common";
import { ConsoleAuditLogger } from "../../infrastructure/audit/console-audit-logger";
import { AUDIT_LOGGER_PORT } from "../../shared/audit";
import { BillerCatalogModule } from "../biller-catalog/biller-catalog.module";
import { FeesCommissionsModule } from "../fees-commissions/fees-commissions.module";
import { FraudChecksModule } from "../fraud-checks/fraud-checks.module";
import {
  BILLER_GATEWAY_PORT,
  PAYMENT_EVENT_PUBLISHER_PORT,
  PaymentProcessingService,
  WALLET_GATEWAY_PORT,
} from "./application";
import {
  StubBillerGatewayAdapter,
  StubPaymentEventPublisher,
  StubWalletGatewayAdapter,
} from "./infrastructure";

@Module({
  imports: [BillerCatalogModule, FeesCommissionsModule, FraudChecksModule],
  providers: [
    StubWalletGatewayAdapter,
    {
      provide: WALLET_GATEWAY_PORT,
      useExisting: StubWalletGatewayAdapter,
    },
    StubBillerGatewayAdapter,
    {
      provide: BILLER_GATEWAY_PORT,
      useExisting: StubBillerGatewayAdapter,
    },
    StubPaymentEventPublisher,
    {
      provide: PAYMENT_EVENT_PUBLISHER_PORT,
      useExisting: StubPaymentEventPublisher,
    },
    ConsoleAuditLogger,
    {
      provide: AUDIT_LOGGER_PORT,
      useExisting: ConsoleAuditLogger,
    },
    PaymentProcessingService,
  ],
  exports: [PaymentProcessingService],
})
export class PaymentProcessingModule {}
