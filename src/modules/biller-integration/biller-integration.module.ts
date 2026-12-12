import { Module } from "@nestjs/common";
import { FailClosedBillerAdapter } from "./adapters/fail-closed-biller-adapter";
import { BILLER_ADAPTER_PORT } from "./ports";

@Module({
  providers: [
    FailClosedBillerAdapter,
    {
      provide: BILLER_ADAPTER_PORT,
      useExisting: FailClosedBillerAdapter,
    },
  ],
  exports: [BILLER_ADAPTER_PORT],
})
export class BillerIntegrationModule {}
