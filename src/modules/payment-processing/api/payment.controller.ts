import { Body, Controller, Get, Headers, Inject, Param, Post, Put, Req, UseGuards } from "@nestjs/common";
import { ApiHeader, ApiOperation, ApiTags } from "@nestjs/swagger";
import { PAYMENT_SERVICE, type PaymentService } from "../application";
import { PayBillDto } from "./payment.dto";
import {
  AdminRoleGuard,
  extractActorContext,
  type AuthenticatedHttpRequest,
} from "../../../shared/security";

@ApiTags("Payment Processing")
@Controller("api/v1/payments")
export class PaymentController {
  constructor(
    @Inject(PAYMENT_SERVICE)
    private readonly payments: PaymentService,
  ) {}

  @Post()
  @ApiHeader({ name: "Idempotency-Key", required: true })
  @ApiOperation({ summary: "Pay a bill from an available wallet balance" })
  pay(
    @Headers("idempotency-key") idempotencyKey: string,
    @Body() body: PayBillDto,
  ) {
    return this.payments.pay({
      ...body,
      idempotencyKey,
    });
  }

  @Get(":paymentId")
  getPayment(@Param("paymentId") paymentId: string) {
    return this.payments.getPayment(paymentId);
  }

  @Post(":paymentId/resolve")
  @UseGuards(AdminRoleGuard)
  resolve(
    @Param("paymentId") paymentId: string,
    @Body() body: {
      outcome: "CONFIRMED" | "REFUSED";
      billerReference?: string;
      reason?: string;
    },
  ) {
    return this.payments.resolveUnknown(
      paymentId,
      body.outcome,
      body.billerReference,
      body.reason,
    );
  }

  @Post("callbacks/:billerCode")
  callback(
    @Param("billerCode") billerCode: string,
    @Headers("x-callback-key") callbackKey: string,
    @Body() body: unknown,
  ) {
    return this.payments.handleBillerCallback(
      billerCode,
      callbackKey,
      body,
    );
  }

  @Get("admin/retry-config")
  @UseGuards(AdminRoleGuard)
  getRetryConfig() {
    return this.payments.getUnknownRetryDelays();
  }

  @Put("admin/retry-config")
  @UseGuards(AdminRoleGuard)
  setRetryConfig(
    @Req() request: AuthenticatedHttpRequest,
    @Body() body: { delays: number[] },
  ) {
    const actor = extractActorContext(request);
    return this.payments.setUnknownRetryDelays(body.delays, actor.actorId);
  }
}
