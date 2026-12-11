import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  AUDIT_LOGGER_PORT,
  type AuditLoggerPort,
} from "../../../shared/audit";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../../../shared/errors";
import {
  Biller,
  BillerServiceEntity,
} from "../domain";
import type {
  BillerCatalogService,
  BillerServiceConfigDto,
  BillerSummaryDto,
  PaymentInputValidationResult,
  ValidatePaymentInputCommand,
} from "./biller-catalog.port";
import type {
  CatalogActorContext,
  CreateBillerCommand,
  CreateBillerServiceCommand,
  UpdateBillerCommand,
  UpdateBillerServiceCommand,
} from "./biller-catalog.commands";
import {
  BILLER_CATALOG_REPOSITORY,
  type BillerCatalogRepositoryPort,
  type BillerServiceWithParentRecord,
} from "./biller-catalog.repository.port";

@Injectable()
export class BillerCatalogServiceImpl implements BillerCatalogService {
  constructor(
    @Inject(BILLER_CATALOG_REPOSITORY)
    private readonly repository: BillerCatalogRepositoryPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  async listActiveBillers(): Promise<BillerSummaryDto[]> {
    const records = await this.repository.findAllBillers({ activeOnly: true });

    return records.map(({ biller, services }) => ({
      id: biller.id,
      code: biller.code,
      name: biller.name,
      protocol: biller.protocol,
      isActive: biller.isActive,
      services: services
        .filter((svc) => svc.isActive)
        .map((svc) => BillerCatalogServiceImpl.toServiceConfigDto(biller, svc)),
    }));
  }

  async getServiceConfig(serviceId: string): Promise<BillerServiceConfigDto> {
    const record = await this.repository.findServiceById(serviceId);
    if (!record) {
      throw new NotFoundError(
        `Biller service "${serviceId}" was not found`,
        "BILLER_SERVICE_NOT_FOUND",
        { serviceId },
      );
    }

    return BillerCatalogServiceImpl.toServiceConfigDto(
      record.biller,
      record.service,
    );
  }

  async getServiceConfigByCode(
    billerCode: string,
    serviceCode: string,
  ): Promise<BillerServiceConfigDto> {
    const record = await this.requireServiceByCode(billerCode, serviceCode);
    return BillerCatalogServiceImpl.toServiceConfigDto(
      record.biller,
      record.service,
    );
  }

  async getActiveServiceSchemaByCode(
    billerCode: string,
    serviceCode: string,
  ): Promise<BillerServiceConfigDto> {
    const record = await this.requireServiceByCode(billerCode, serviceCode);
    record.service.ensureAvailable(record.biller);
    return BillerCatalogServiceImpl.toServiceConfigDto(
      record.biller,
      record.service,
    );
  }

  async validatePaymentInput(
    command: ValidatePaymentInputCommand,
  ): Promise<PaymentInputValidationResult> {
    const record = await this.resolveServiceRecord(command);
    const serviceConfig = BillerCatalogServiceImpl.toServiceConfigDto(
      record.biller,
      record.service,
    );

    const outcome = record.service.validateRequest(
      record.biller,
      command.inputs,
      command.amount,
    );

    return {
      valid: outcome.valid,
      serviceConfig,
      ...(outcome.errors.length > 0 ? { errors: outcome.errors } : {}),
    };
  }

  async createBiller(
    command: CreateBillerCommand,
    actor: CatalogActorContext,
  ): Promise<BillerSummaryDto> {
    const normalizedCode = command.code?.trim().toUpperCase();
    if (normalizedCode) {
      const existing = await this.repository.findBillerByCode(normalizedCode);
      if (existing) {
        throw new ConflictError(
          `Biller with code "${normalizedCode}" already exists`,
          "BILLER_ALREADY_EXISTS",
          { billerCode: normalizedCode },
        );
      }
    }

    const biller = Biller.create({
      id: randomUUID(),
      code: command.code,
      name: command.name,
      protocol: command.protocol,
      isActive: command.isActive ?? true,
    });

    const saved = await this.repository.saveBiller(biller);

    await this.recordAudit({
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      action: "BILLER_CREATED",
      entityType: "Biller",
      entityId: saved.id,
      newValue: BillerCatalogServiceImpl.snapshotBiller(saved),
      reason: actor.reason ?? "Admin created biller",
    });

    return {
      id: saved.id,
      code: saved.code,
      name: saved.name,
      protocol: saved.protocol,
      isActive: saved.isActive,
      services: [],
    };
  }

  async updateBiller(
    billerId: string,
    command: UpdateBillerCommand,
    actor: CatalogActorContext,
  ): Promise<BillerSummaryDto> {
    const biller = await this.requireBiller(billerId);
    const oldValue = BillerCatalogServiceImpl.snapshotBiller(biller);

    biller.update({
      name: command.name,
      protocol: command.protocol,
    });

    const saved = await this.repository.saveBiller(biller);

    await this.recordAudit({
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      action: "BILLER_UPDATED",
      entityType: "Biller",
      entityId: saved.id,
      oldValue,
      newValue: BillerCatalogServiceImpl.snapshotBiller(saved),
      reason: actor.reason ?? "Admin updated biller",
    });

    return this.buildBillerSummary(saved);
  }

  async setBillerStatus(
    billerId: string,
    isActive: boolean,
    actor: CatalogActorContext,
  ): Promise<BillerSummaryDto> {
    const biller = await this.requireBiller(billerId);
    const oldValue = BillerCatalogServiceImpl.snapshotBiller(biller);

    if (isActive) {
      biller.activate();
    } else {
      biller.disable();
    }

    const saved = await this.repository.saveBiller(biller);

    await this.recordAudit({
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      action: "BILLER_STATUS_CHANGED",
      entityType: "Biller",
      entityId: saved.id,
      oldValue,
      newValue: BillerCatalogServiceImpl.snapshotBiller(saved),
      reason:
        actor.reason ??
        (isActive ? "Admin enabled biller" : "Admin disabled biller"),
    });

    return this.buildBillerSummary(saved);
  }

  async createService(
    billerId: string,
    command: CreateBillerServiceCommand,
    actor: CatalogActorContext,
  ): Promise<BillerServiceConfigDto> {
    const biller = await this.requireBiller(billerId);
    const normalizedServiceCode = command.serviceCode?.trim().toUpperCase();

    if (normalizedServiceCode) {
      const duplicate = await this.repository.findServiceByBillerAndCode(
        billerId,
        normalizedServiceCode,
      );
      if (duplicate) {
        throw new ConflictError(
          `Service "${normalizedServiceCode}" already exists for biller "${biller.code}"`,
          "BILLER_SERVICE_ALREADY_EXISTS",
          { billerId, serviceCode: normalizedServiceCode },
        );
      }
    }

    const service = BillerServiceEntity.create({
      id: randomUUID(),
      billerId: biller.id,
      serviceCode: command.serviceCode,
      name: command.name,
      category: command.category,
      minAmount: command.minAmount,
      maxAmount: command.maxAmount,
      inputFields: command.inputFields,
      isActive: command.isActive ?? true,
    });

    const saved = await this.repository.saveService(service);

    await this.recordAudit({
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      action: "BILLER_SERVICE_CREATED",
      entityType: "BillerService",
      entityId: saved.id,
      newValue: BillerCatalogServiceImpl.snapshotService(saved),
      reason: actor.reason ?? "Admin created biller service",
    });

    return BillerCatalogServiceImpl.toServiceConfigDto(biller, saved);
  }

  async updateService(
    serviceId: string,
    command: UpdateBillerServiceCommand,
    actor: CatalogActorContext,
  ): Promise<BillerServiceConfigDto> {
    const record = await this.repository.findServiceById(serviceId);
    if (!record) {
      throw new NotFoundError(
        `Biller service "${serviceId}" was not found`,
        "BILLER_SERVICE_NOT_FOUND",
        { serviceId },
      );
    }

    const oldValue = BillerCatalogServiceImpl.snapshotService(record.service);
    record.service.update(command);

    const saved = await this.repository.saveService(record.service);

    await this.recordAudit({
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      action: "BILLER_SERVICE_UPDATED",
      entityType: "BillerService",
      entityId: saved.id,
      oldValue,
      newValue: BillerCatalogServiceImpl.snapshotService(saved),
      reason: actor.reason ?? "Admin updated biller service",
    });

    return BillerCatalogServiceImpl.toServiceConfigDto(record.biller, saved);
  }

  private async resolveServiceRecord(
    command: ValidatePaymentInputCommand,
  ): Promise<BillerServiceWithParentRecord> {
    if (command.serviceId) {
      const found = await this.repository.findServiceById(command.serviceId);
      if (!found) {
        throw new NotFoundError(
          `Biller service "${command.serviceId}" was not found`,
          "BILLER_SERVICE_NOT_FOUND",
          { serviceId: command.serviceId },
        );
      }
      return found;
    }

    if (command.billerCode && command.serviceCode) {
      return this.requireServiceByCode(command.billerCode, command.serviceCode);
    }

    throw new ValidationError(
      "Either serviceId or (billerCode and serviceCode) must be provided",
      "MISSING_SERVICE_IDENTIFIER",
    );
  }

  private async requireServiceByCode(
    billerCode: string,
    serviceCode: string,
  ): Promise<BillerServiceWithParentRecord> {
    const normalizedBiller = billerCode.trim().toUpperCase();
    const normalizedService = serviceCode.trim().toUpperCase();
    const found = await this.repository.findServiceByCode(
      normalizedBiller,
      normalizedService,
    );
    if (!found) {
      throw new NotFoundError(
        `Service "${normalizedService}" for biller "${normalizedBiller}" was not found`,
        "BILLER_SERVICE_NOT_FOUND",
        { billerCode: normalizedBiller, serviceCode: normalizedService },
      );
    }
    return found;
  }

  private async buildBillerSummary(biller: Biller): Promise<BillerSummaryDto> {
    const allBillers = await this.repository.findAllBillers();
    const matched = allBillers.find((entry) => entry.biller.id === biller.id);
    const services = matched
      ? matched.services.map((svc) =>
          BillerCatalogServiceImpl.toServiceConfigDto(biller, svc),
        )
      : [];

    return {
      id: biller.id,
      code: biller.code,
      name: biller.name,
      protocol: biller.protocol,
      isActive: biller.isActive,
      services,
    };
  }

  private async requireBiller(billerId: string): Promise<Biller> {
    const biller = await this.repository.findBillerById(billerId);
    if (!biller) {
      throw new NotFoundError(
        `Biller "${billerId}" was not found`,
        "BILLER_NOT_FOUND",
        { billerId },
      );
    }
    return biller;
  }

  private async recordAudit(
    entry: Parameters<AuditLoggerPort["record"]>[0],
  ): Promise<void> {
    // TODO(audit-tx): Execute repository write and audit record inside one DB transaction
    // once Students 1 and 4 add the shared `audit_logs` table (US-25 / Rule 5).
    await this.auditLogger.record(entry);
  }

  private static toServiceConfigDto(
    biller: Biller,
    service: BillerServiceEntity,
  ): BillerServiceConfigDto {
    return {
      billerId: biller.id,
      billerCode: biller.code,
      billerName: biller.name,
      protocol: biller.protocol,
      isBillerActive: biller.isActive,
      serviceId: service.id,
      serviceCode: service.serviceCode,
      serviceName: service.name,
      category: service.category,
      minAmount: service.minAmount.toFixedString(),
      maxAmount: service.maxAmount.toFixedString(),
      inputFields: service.inputFields,
      isServiceActive: service.isActive,
    };
  }

  private static snapshotBiller(biller: Biller): Record<string, unknown> {
    return {
      id: biller.id,
      code: biller.code,
      name: biller.name,
      protocol: biller.protocol,
      isActive: biller.isActive,
    };
  }

  private static snapshotService(
    service: BillerServiceEntity,
  ): Record<string, unknown> {
    return {
      id: service.id,
      billerId: service.billerId,
      serviceCode: service.serviceCode,
      name: service.name,
      category: service.category,
      minAmount: service.minAmount.toFixedString(),
      maxAmount: service.maxAmount.toFixedString(),
      inputFields: service.inputFields,
      isActive: service.isActive,
    };
  }
}
