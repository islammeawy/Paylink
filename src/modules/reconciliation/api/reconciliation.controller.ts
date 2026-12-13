import { Body, Controller, Inject, Post, Req, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  AdminRoleGuard,
  extractActorContext,
  type AuthenticatedHttpRequest,
} from "../../../shared/security";
import {
  RECONCILIATION_SERVICE,
  type ReconciliationService,
} from "../application";
import { ImportSettlementDto } from "./reconciliation.dto";

@ApiTags("Reconciliation")
@Controller("api/v1/admin/reconciliation")
@UseGuards(AdminRoleGuard)
export class ReconciliationController {
  constructor(
    @Inject(RECONCILIATION_SERVICE)
    private readonly reconciliation: ReconciliationService,
  ) {}

  @Post("settlements")
  @ApiOperation({ summary: "Import and reconcile a daily settlement file" })
  importSettlement(
    @Req() request: AuthenticatedHttpRequest,
    @Body() body: ImportSettlementDto,
  ) {
    const actor = extractActorContext(request);
    return this.reconciliation.importSettlement({
      billerCode: body.billerCode,
      settlementDate: body.settlementDate,
      fileName: body.fileName,
      fileContent: body.fileContent ?? "",
      uploadedBy: actor.actorId,
      records: body.records ?? [],
    });
  }
}
