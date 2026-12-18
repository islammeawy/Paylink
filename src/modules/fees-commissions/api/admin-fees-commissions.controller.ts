import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  AdminRoleGuard,
  extractActorContext,
  type AuthenticatedHttpRequest,
} from "../../../shared/security";
import { FeesCommissionsServiceImpl } from "../application";
import { SetPromotionDto, UpsertFeeConfigDto } from "./fees-commissions.dto";

@ApiTags("Fees & Commissions (Admin)")
@ApiBearerAuth()
@ApiHeader({
  name: "x-user-role",
  description: "Must be ADMIN when calling without JWT auth middleware",
  required: false,
})
@ApiHeader({
  name: "x-actor-id",
  description: "Admin identifier recorded in audit logs",
  required: false,
})
@UseGuards(AdminRoleGuard)
@Controller("api/v1/admin")
export class AdminFeesCommissionsController {
  constructor(
    @Inject(FeesCommissionsServiceImpl)
    private readonly feesService: FeesCommissionsServiceImpl,
  ) {}

  @Get("fees")
  @ApiOperation({ summary: "List all active service fee configurations" })
  @ApiResponse({ status: 200, description: "Active fee configurations returned" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  async listFeeConfigurations() {
    return this.feesService.listFeeConfigurations();
  }

  @Put("fees/:serviceId")
  @ApiOperation({
    summary: "Create or update runtime fee configuration for a biller service",
  })
  @ApiParam({ name: "serviceId" })
  @ApiResponse({ status: 200, description: "Fee configuration saved" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  @ApiResponse({ status: 404, description: "Referenced service not found" })
  @ApiResponse({ status: 422, description: "Invalid or negative fee configuration" })
  async upsertFeeConfiguration(
    @Param("serviceId") serviceId: string,
    @Body() body: UpsertFeeConfigDto,
    @Req() request: AuthenticatedHttpRequest,
  ) {
    const actor = {
      ...extractActorContext(request),
      ...(body.reason ? { reason: body.reason } : {}),
    };
    return this.feesService.upsertFeeConfiguration(serviceId, body, actor);
  }

  @Get("promotions")
  @ApiOperation({ summary: "List configured biller zero-fee promotions" })
  @ApiResponse({ status: 200, description: "Promotions returned" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  async listPromotions() {
    return this.feesService.listPromotions();
  }

  @Put("promotions")
  @ApiOperation({
    summary: "Configure or update a biller zero-fee promotion window",
  })
  @ApiResponse({ status: 200, description: "Promotion configured" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  @ApiResponse({ status: 404, description: "Referenced biller or promotion not found" })
  @ApiResponse({
    status: 409,
    description: "Overlapping active promotion exists for another window/biller",
  })
  @ApiResponse({ status: 422, description: "Invalid promotion dates (startDate >= endDate)" })
  async setPromotion(
    @Body() body: SetPromotionDto,
    @Req() request: AuthenticatedHttpRequest,
  ) {
    const actor = {
      ...extractActorContext(request),
      ...(body.reason ? { reason: body.reason } : {}),
    };
    return this.feesService.setPromotion(body, actor);
  }
}
