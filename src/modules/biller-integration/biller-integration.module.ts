import { Module } from "@nestjs/common";
import { BillerAdapterFactory, FactoryBillerAdapter } from "./factory";
import { BILLER_ADAPTER_PORT } from "./ports";

@Module({
  providers: [
    BillerAdapterFactory,
    FactoryBillerAdapter,
    {
      provide: BILLER_ADAPTER_PORT,
      useExisting: FactoryBillerAdapter,
    },
  ],
  exports: [BILLER_ADAPTER_PORT],
})
export class BillerIntegrationModule {}
