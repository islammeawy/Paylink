import { Body, Controller, Get, Inject, Param, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { PAYMENT_SERVICE, type PaymentService } from "../application";
import { CreateInquiryDto } from "./inquiry.dto";

@ApiTags("Bill Inquiries")
@Controller("api/v1/inquiries")
export class InquiryController {
  constructor(
    @Inject(PAYMENT_SERVICE)
    private readonly payments: PaymentService,
  ) {}

  @Post()
  @ApiOperation({ summary: "Create a bill inquiry and calculate fee breakdown" })
  createInquiry(@Body() body: CreateInquiryDto) {
    return this.payments.createInquiry(body);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get an existing bill inquiry by ID" })
  getInquiry(@Param("id") id: string) {
    return this.payments.getInquiry(id);
  }
}
