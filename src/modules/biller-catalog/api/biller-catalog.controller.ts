import { Body, Controller, Get, HttpCode, Inject, Param, Post } from "@nestjs/common";
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from "@nestjs/swagger";
import { BillerCatalogServiceImpl } from "../application";
import { ValidatePaymentInputBodyDto } from "./biller-catalog.dto";

@ApiTags("Biller Catalog (Customer)")
@Controller("api/v1/billers")
export class BillerCatalogController {
  constructor(
    @Inject(BillerCatalogServiceImpl)
    private readonly catalogService: BillerCatalogServiceImpl,
  ) {}

  @Get()
  @ApiOperation({ summary: "List all active billers and active services" })
  @ApiResponse({ status: 200, description: "Active billers returned" })
  async listActiveBillers() {
    return this.catalogService.listActiveBillers();
  }

  @Get(":code/services/:serviceCode")
  @ApiOperation({
    summary: "Get service configuration and input validation schema",
  })
  @ApiParam({ name: "code", example: "ELECTROCO" })
  @ApiParam({ name: "serviceCode", example: "ELECTRICITY" })
  @ApiResponse({ status: 200, description: "Service schema returned" })
  @ApiResponse({ status: 404, description: "Biller or service not found" })
  @ApiResponse({ status: 503, description: "Biller or service is disabled" })
  async getServiceSchema(
    @Param("code") code: string,
    @Param("serviceCode") serviceCode: string,
  ) {
    return this.catalogService.getActiveServiceSchemaByCode(code, serviceCode);
  }

  @Post("services/:serviceId/validate")
  @HttpCode(200)
  @ApiOperation({
    summary: "Validate inquiry/payment input fields and amount bounds",
  })
  @ApiParam({ name: "serviceId" })
  @ApiResponse({ status: 200, description: "Validation result returned" })
  @ApiResponse({ status: 404, description: "Service not found" })
  @ApiResponse({ status: 503, description: "Biller or service is disabled" })
  async validateInputs(
    @Param("serviceId") serviceId: string,
    @Body() body: ValidatePaymentInputBodyDto,
  ) {
    return this.catalogService.validatePaymentInput({
      serviceId,
      inputs: body.inputs,
      amount: body.amount,
    });
  }
}
