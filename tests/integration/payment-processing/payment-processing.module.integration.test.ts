import type { INestApplicationContext } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../../../src/app.module";
import { BILLER_CATALOG_SERVICE } from "../../../src/modules/biller-catalog/application";
import { FEE_CALCULATOR } from "../../../src/modules/fees-commissions/application";
import { FRAUD_CHECKER } from "../../../src/modules/fraud-checks/application";
import {
  BILLER_GATEWAY_PORT,
  PAYMENT_EVENT_PUBLISHER_PORT,
  PaymentProcessingService,
  WALLET_GATEWAY_PORT,
} from "../../../src/modules/payment-processing/application";
import { PaymentProcessingModule } from "../../../src/modules/payment-processing/payment-processing.module";

describe("PaymentProcessingModule DI wiring integration", () => {
  let appContext: INestApplicationContext;

  beforeAll(async () => {
    appContext = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });
  });

  afterAll(async () => {
    await appContext.close();
  });

  it("wires Student 2 public tokens and Student 1/4 outbound stubs inside PaymentProcessingModule", () => {
    const paymentModule = appContext.select(PaymentProcessingModule);
    const service = paymentModule.get(PaymentProcessingService);

    expect(service).toBeDefined();
    expect(service.getWiringSnapshot()).toEqual({
      billerCatalogWired: true,
      feeCalculatorWired: true,
      fraudCheckerWired: true,
      walletGatewayWired: true,
      billerGatewayWired: true,
      eventPublisherWired: true,
      auditLoggerWired: true,
    });

    expect(paymentModule.get(BILLER_CATALOG_SERVICE)).toBeDefined();
    expect(paymentModule.get(FEE_CALCULATOR)).toBeDefined();
    expect(paymentModule.get(FRAUD_CHECKER)).toBeDefined();
    expect(paymentModule.get(WALLET_GATEWAY_PORT)).toBeDefined();
    expect(paymentModule.get(BILLER_GATEWAY_PORT)).toBeDefined();
    expect(paymentModule.get(PAYMENT_EVENT_PUBLISHER_PORT)).toBeDefined();
  });
});
