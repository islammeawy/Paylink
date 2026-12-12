import { Body, Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { WALLET_SERVICE, type WalletService } from "../application";
import {
  RegisterAccountDto,
  RefundRequestDto,
  RefundDecisionDto,
  TopUpWalletDto,
  VerifyAccountDto,
} from "./wallet.dto";
import {
  AdminRoleGuard,
  extractActorContext,
  type AuthenticatedHttpRequest,
} from "../../../shared/security";

@ApiTags("Accounts and Wallet")
@Controller("api/v1")
export class WalletController {
  constructor(
    @Inject(WALLET_SERVICE)
    private readonly wallet: WalletService,
  ) {}

  @Post("accounts")
  @ApiOperation({ summary: "Register a customer or agent account" })
  register(@Body() body: RegisterAccountDto) {
    return this.wallet.register(body);
  }

  @Post("accounts/:accountId/verify")
  verify(
    @Param("accountId") accountId: string,
    @Body() body: VerifyAccountDto,
  ) {
    return this.wallet.verify(accountId, body.nationalId);
  }

  @Get("accounts/search")
  search(@Query("q") query: string) {
    return this.wallet.searchAccounts(query);
  }

  @Get("accounts/:accountId")
  findAccount(@Param("accountId") accountId: string) {
    return this.wallet.findAccount(accountId);
  }

  @Get("wallets/:walletId")
  getBalance(@Param("walletId") walletId: string) {
    return this.wallet.getBalance(walletId);
  }

  @Get("wallets/:walletId/history")
  getHistory(@Param("walletId") walletId: string) {
    return this.wallet.getHistory(walletId);
  }

  @Post("wallets/top-up")
  topUp(@Body() body: TopUpWalletDto) {
    return this.wallet.topUp(body, {
      actorId: body.reference,
      actorRole: "SUPPORT",
      reason: `Wallet top-up via ${body.source}`,
    });
  }

  @Post("refunds")
  requestRefund(@Body() body: RefundRequestDto) {
    return this.wallet.requestRefund(body);
  }

  @Post("admin/refunds/:refundRequestId/approve")
  @UseGuards(AdminRoleGuard)
  approveRefund(
    @Param("refundRequestId") refundRequestId: string,
    @Req() request: AuthenticatedHttpRequest,
    @Body() body: RefundDecisionDto,
  ) {
    const actor = extractActorContext(request);
    return this.wallet.approveRefund({
      refundRequestId,
      reviewerId: actor.actorId,
      reason: body.reason,
    });
  }

  @Post("admin/refunds/:refundRequestId/reject")
  @UseGuards(AdminRoleGuard)
  rejectRefund(
    @Param("refundRequestId") refundRequestId: string,
    @Req() request: AuthenticatedHttpRequest,
    @Body() body: RefundDecisionDto,
  ) {
    const actor = extractActorContext(request);
    return this.wallet.rejectRefund({
      refundRequestId,
      reviewerId: actor.actorId,
      reason: body.reason,
    });
  }
}
