import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  AdminRoleGuard,
  extractActorContext,
  type AuthenticatedHttpRequest,
} from "../../../shared/security";
import { FraudChecksServiceImpl } from "../application";
import { CreateFraudBlockDto, UpdateFraudLimitsDto } from "./fraud-checks.dto";

@ApiTags("Fraud Checks (Admin / Support)")
@ApiBearerAuth()
@ApiHeader({
  name: "x-user-role",
  description: "Must be ADMIN when calling without JWT auth middleware",
  required: false,
})
@ApiHeader({
  name: "x-actor-id",
  description: "Admin or support actor identifier recorded in audit logs",
  required: false,
})
@UseGuards(AdminRoleGuard)
@Controller("api/v1/admin/fraud")
export class AdminFraudChecksController {
  constructor(
    @Inject(FraudChecksServiceImpl)
    private readonly fraudService: FraudChecksServiceImpl,
  ) {}

  @Get("limits")
  @ApiOperation({ summary: "Get active runtime fraud rules and payment limits" })
  @ApiResponse({ status: 200, description: "Active fraud limits returned" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  async getLimits() {
    return this.fraudService.getLimits();
  }

  @Put("limits")
  @ApiOperation({
    summary: "Update daily, single-transaction, or velocity fraud limits at runtime",
  })
  @ApiResponse({ status: 200, description: "Fraud limits updated" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  @ApiResponse({
    status: 422,
    description: "Invalid, negative, zero, or inverted fraud limits",
  })
  async updateLimits(
    @Body() body: UpdateFraudLimitsDto,
    @Req() request: AuthenticatedHttpRequest,
  ) {
    const actor = {
      ...extractActorContext(request),
      ...(body.reason ? { reason: body.reason } : {}),
    };
    return this.fraudService.updateLimits(body, actor);
  }

  @Get("blocks")
  @ApiOperation({ summary: "List customer fraud blocks" })
  @ApiQuery({ name: "customerId", required: false })
  @ApiQuery({ name: "activeOnly", required: false, example: "true" })
  @ApiResponse({ status: 200, description: "Fraud blocks returned" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  async listBlocks(
    @Query("customerId") customerId?: string,
    @Query("activeOnly") activeOnly?: string,
  ) {
    return this.fraudService.listBlocks({
      ...(customerId ? { customerId } : {}),
      ...(activeOnly !== undefined ? { activeOnly: activeOnly === "true" } : {}),
    });
  }

  @Post("blocks")
  @ApiOperation({ summary: "Block a customer account manually or temporarily" })
  @ApiResponse({ status: 201, description: "Customer fraud block created" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  @ApiResponse({ status: 422, description: "Invalid block payload" })
  async blockCustomer(
    @Body() body: CreateFraudBlockDto,
    @Req() request: AuthenticatedHttpRequest,
  ) {
    const actor = {
      ...extractActorContext(request),
      reason: body.reason,
    };
    return this.fraudService.blockCustomer(body, actor);
  }

  @Delete("blocks/:id")
  @ApiOperation({ summary: "Unblock a customer by deactivating a fraud block" })
  @ApiParam({ name: "id" })
  @ApiQuery({ name: "reason", required: false })
  @ApiResponse({ status: 200, description: "Fraud block deactivated" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  @ApiResponse({ status: 404, description: "Fraud block not found" })
  async unblockCustomer(
    @Param("id") id: string,
    @Req() request: AuthenticatedHttpRequest,
    @Query("reason") reason?: string,
  ) {
    const actor = {
      ...extractActorContext(request),
      ...(reason ? { reason } : {}),
    };
    return this.fraudService.unblockCustomer(id, actor);
  }
}
