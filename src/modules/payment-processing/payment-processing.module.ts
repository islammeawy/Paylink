import { Module } from "@nestjs/common";
import { DatabaseModule } from "../../infrastructure/database/database.module";
import { AccountsWalletModule } from "../accounts-wallet/accounts-wallet.module";
import { BillerCatalogModule } from "../biller-catalog/biller-catalog.module";
import { BillerIntegrationModule } from "../biller-integration/biller-integration.module";
import { FeesCommissionsModule } from "../fees-commissions/fees-commissions.module";
import { FraudChecksModule } from "../fraud-checks/fraud-checks.module";
import { NotificationsModule } from "../notifications/notifications.module";
import {
  PAYMENT_EVENT_PUBLISHER_PORT,
  PAYMENT_REPOSITORY,
  PAYMENT_SERVICE,
  PaymentRetryWorker,
  PaymentServiceImpl,
} from "./application";
import { PaymentController } from "./api/payment.controller";
import {
  PrismaPaymentRepository,
  StubPaymentEventPublisher,
} from "./infrastructure";

@Module({
  controllers: [PaymentController],
  imports: [
    DatabaseModule,
    AccountsWalletModule,
    BillerCatalogModule,
    FeesCommissionsModule,
    FraudChecksModule,
    BillerIntegrationModule,
    NotificationsModule,
  ],
  providers: [
    PrismaPaymentRepository,
    {
      provide: PAYMENT_REPOSITORY,
      useExisting: PrismaPaymentRepository,
    },
    StubPaymentEventPublisher,
    {
      provide: PAYMENT_EVENT_PUBLISHER_PORT,
      useExisting: StubPaymentEventPublisher,
    },
    PaymentServiceImpl,
    PaymentRetryWorker,
    {
      provide: PAYMENT_SERVICE,
      useExisting: PaymentServiceImpl,
    },
  ],
  exports: [PAYMENT_SERVICE, PAYMENT_EVENT_PUBLISHER_PORT],
})
export class PaymentProcessingModule {}
