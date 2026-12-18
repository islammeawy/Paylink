import {
  Body,
  Controller,
  Inject,
  Param,
  Patch,
  Post,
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
import { BillerCatalogServiceImpl } from "../application";
import {
  AdminRoleGuard,
  extractActorContext,
  type AuthenticatedHttpRequest,
} from "../../../shared/security";
import {
  CreateBillerDto,
  CreateBillerServiceDto,
  ToggleBillerStatusDto,
  UpdateBillerDto,
  UpdateBillerServiceDto,
} from "./biller-catalog.dto";

@ApiTags("Biller Catalog (Admin)")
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
export class AdminBillerCatalogController {
  constructor(
    @Inject(BillerCatalogServiceImpl)
    private readonly catalogService: BillerCatalogServiceImpl,
  ) {}

  @Post("billers")
  @ApiOperation({ summary: "Create a new biller" })
  @ApiResponse({ status: 201, description: "Biller created" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  @ApiResponse({ status: 409, description: "Biller code already exists" })
  async createBiller(
    @Body() body: CreateBillerDto,
    @Req() request: AuthenticatedHttpRequest,
  ) {
    return this.catalogService.createBiller(body, extractActorContext(request));
  }

  @Patch("billers/:id")
  @ApiOperation({ summary: "Update biller metadata" })
  @ApiParam({ name: "id" })
  @ApiResponse({ status: 200, description: "Biller updated" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  @ApiResponse({ status: 404, description: "Biller not found" })
  async updateBiller(
    @Param("id") id: string,
    @Body() body: UpdateBillerDto,
    @Req() request: AuthenticatedHttpRequest,
  ) {
    return this.catalogService.updateBiller(
      id,
      body,
      extractActorContext(request),
    );
  }

  @Patch("billers/:id/status")
  @ApiOperation({ summary: "Enable or disable a biller" })
  @ApiParam({ name: "id" })
  @ApiResponse({ status: 200, description: "Biller status updated" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  @ApiResponse({ status: 404, description: "Biller not found" })
  async setBillerStatus(
    @Param("id") id: string,
    @Body() body: ToggleBillerStatusDto,
    @Req() request: AuthenticatedHttpRequest,
  ) {
    const actor = {
      ...extractActorContext(request),
      ...(body.reason ? { reason: body.reason } : {}),
    };
    return this.catalogService.setBillerStatus(id, body.isActive, actor);
  }

  @Post("billers/:billerId/services")
  @ApiOperation({ summary: "Add a service to an existing biller" })
  @ApiParam({ name: "billerId" })
  @ApiResponse({ status: 201, description: "Biller service created" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  @ApiResponse({ status: 404, description: "Parent biller not found" })
  @ApiResponse({ status: 409, description: "Service code already exists" })
  async createService(
    @Param("billerId") billerId: string,
    @Body() body: CreateBillerServiceDto,
    @Req() request: AuthenticatedHttpRequest,
  ) {
    return this.catalogService.createService(
      billerId,
      body,
      extractActorContext(request),
    );
  }

  @Patch("services/:id")
  @ApiOperation({ summary: "Update or toggle a biller service" })
  @ApiParam({ name: "id" })
  @ApiResponse({ status: 200, description: "Biller service updated" })
  @ApiResponse({ status: 403, description: "Admin privileges required" })
  @ApiResponse({ status: 404, description: "Biller service not found" })
  async updateService(
    @Param("id") id: string,
    @Body() body: UpdateBillerServiceDto,
    @Req() request: AuthenticatedHttpRequest,
  ) {
    return this.catalogService.updateService(
      id,
      body,
      extractActorContext(request),
    );
  }
}
