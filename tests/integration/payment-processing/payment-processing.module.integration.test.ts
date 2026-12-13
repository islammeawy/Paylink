import type { INestApplicationContext } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../../../src/app.module";
import { WALLET_SERVICE } from "../../../src/modules/accounts-wallet/application/wallet.port";
import { BILLER_CATALOG_SERVICE } from "../../../src/modules/biller-catalog/application";
import { BILLER_ADAPTER_PORT } from "../../../src/modules/biller-integration/ports";
import { FEE_CALCULATOR } from "../../../src/modules/fees-commissions/application";
import { FRAUD_CHECKER } from "../../../src/modules/fraud-checks/application";
import {
  PAYMENT_EVENT_PUBLISHER_PORT,
  PAYMENT_SERVICE,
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

  it("wires Student 1, 2, and 4 tokens plus event publisher inside PaymentProcessingModule", () => {
    const paymentModule = appContext.select(PaymentProcessingModule);

    expect(paymentModule.get(PAYMENT_SERVICE)).toBeDefined();
    expect(paymentModule.get(PAYMENT_EVENT_PUBLISHER_PORT)).toBeDefined();
    expect(paymentModule.get(BILLER_CATALOG_SERVICE)).toBeDefined();
    expect(paymentModule.get(FEE_CALCULATOR)).toBeDefined();
    expect(paymentModule.get(FRAUD_CHECKER)).toBeDefined();
    expect(paymentModule.get(WALLET_SERVICE)).toBeDefined();
    expect(paymentModule.get(BILLER_ADAPTER_PORT)).toBeDefined();
  });
});

