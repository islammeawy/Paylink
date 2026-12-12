import { Module } from "@nestjs/common";
import { DatabaseModule } from "../../infrastructure/database/database.module";
import {
  WALLET_REPOSITORY,
  WALLET_SERVICE,
  WalletServiceImpl,
} from "./application";
import { PrismaWalletRepository } from "./infrastructure";
import { WalletController } from "./api/wallet.controller";

@Module({
  imports: [DatabaseModule],
  controllers: [WalletController],
  providers: [
    PrismaWalletRepository,
    {
      provide: WALLET_REPOSITORY,
      useExisting: PrismaWalletRepository,
    },
    WalletServiceImpl,
    {
      provide: WALLET_SERVICE,
      useExisting: WalletServiceImpl,
    },
  ],
  exports: [WALLET_SERVICE],
})
export class AccountsWalletModule {}
