import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  AUDIT_LOGGER_PORT,
  type AuditLoggerPort,
} from "../../../shared/audit";
import { ConflictError, NotFoundError } from "../../../shared/errors";
import {
  DEFAULT_AGENT_COMMISSION_RATE,
  FeeCalculationEngine,
  FeeConfiguration,
  Promotion,
} from "../domain";
import type {
  AgentCommissionResult,
  CalculateCommissionCommand,
  CalculateFeeCommand,
  FeeCalculationResult,
  FeeCalculator,
} from "./fee-calculator.port";
import type {
  FeeConfigurationDto,
  FeesActorContext,
  PromotionDto,
  SetPromotionCommand,
  UpsertFeeConfigCommand,
} from "./fees-commissions.commands";
import {
  FEES_COMMISSIONS_REPOSITORY,
  type FeesCommissionsRepositoryPort,
} from "./fees-commissions.repository.port";

const AGENT_COMMISSION_RATE_CONFIG_KEY = "fees.agent_commission_rate";

@Injectable()
export class FeesCommissionsServiceImpl implements FeeCalculator {
  private readonly engine = new FeeCalculationEngine();

  constructor(
    @Inject(FEES_COMMISSIONS_REPOSITORY)
    private readonly repository: FeesCommissionsRepositoryPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  async calculateFee(
    command: CalculateFeeCommand,
  ): Promise<FeeCalculationResult> {
    const config = await this.repository.findActiveFeeConfigByServiceId(
      command.serviceId,
    );
    if (!config) {
      throw new NotFoundError(
        `No active fee configuration found for service "${command.serviceId}"`,
        "FEE_CONFIGURATION_NOT_FOUND",
        { serviceId: command.serviceId },
      );
    }

    const evaluatedAt = command.at ?? new Date();
    const promotion = await this.repository.findEffectivePromotionForBiller(
      command.billerId,
      evaluatedAt,
    );

    const domainResult = this.engine.calculateFee({
      billerId: command.billerId,
      billAmount: command.billAmount,
      config,
      promotion,
      at: evaluatedAt,
    });

    return {
      billAmount: domainResult.billAmount.toFixedString(),
      feeAmount: domainResult.feeAmount.toFixedString(),
      totalAmount: domainResult.totalAmount.toFixedString(),
      strategyType: domainResult.strategyType,
      promotionApplied: domainResult.promotionApplied,
      ...(domainResult.promotionId !== undefined
        ? { promotionId: domainResult.promotionId }
        : {}),
      roundingMode: "HALF_UP",
    };
  }

  async calculateAgentCommission(
    command: CalculateCommissionCommand,
  ): Promise<AgentCommissionResult> {
    const configuredRate = await this.repository.getSystemConfigValue(
      AGENT_COMMISSION_RATE_CONFIG_KEY,
    );
    const rate = configuredRate ?? DEFAULT_AGENT_COMMISSION_RATE;
    const result = this.engine.calculateCommission(command.feeAmount, rate);

    return {
      feeAmount: result.feeAmount.toFixedString(),
      commissionRate: result.commissionRate,
      commissionAmount: result.commissionAmount.toFixedString(),
      roundingMode: "HALF_UP",
    };
  }

  async listFeeConfigurations(): Promise<FeeConfigurationDto[]> {
    const configs = await this.repository.findAllActiveFeeConfigs();
    return configs.map((cfg) => FeesCommissionsServiceImpl.toFeeConfigDto(cfg));
  }

  async upsertFeeConfiguration(
    serviceId: string,
    command: UpsertFeeConfigCommand,
    actor: FeesActorContext,
  ): Promise<FeeConfigurationDto> {
    const existing =
      await this.repository.findActiveFeeConfigByServiceId(serviceId);
    const oldValue = existing
      ? FeesCommissionsServiceImpl.toFeeConfigDto(existing)
      : undefined;

    const nextConfig = FeeConfiguration.create({
      id: randomUUID(),
      serviceId,
      strategyType: command.strategyType,
      fixedFee: command.fixedFee ?? null,
      percentageRate: command.percentageRate ?? null,
      minFee: command.minFee ?? null,
      tierThreshold: command.tierThreshold ?? null,
      feeUpToThreshold: command.feeUpToThreshold ?? null,
      feeAboveThreshold: command.feeAboveThreshold ?? null,
      isActive: true,
    });

    const saved = await this.repository.upsertFeeConfigForService(nextConfig);
    const dto = FeesCommissionsServiceImpl.toFeeConfigDto(saved);

    // TODO(audit-tx): Execute fee update and audit log inside one DB transaction
    // once Students 1 and 4 add the shared `audit_logs` table (US-25 / Rule 5).
    await this.auditLogger.record({
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      action: "FEE_CONFIGURATION_UPDATED",
      entityType: "FeeConfiguration",
      entityId: saved.id,
      oldValue,
      newValue: dto,
      reason: actor.reason ?? "Admin updated fee configuration",
    });

    return dto;
  }

  async listPromotions(): Promise<PromotionDto[]> {
    const promotions = await this.repository.findAllPromotions();
    return promotions.map((promo) =>
      FeesCommissionsServiceImpl.toPromotionDto(promo),
    );
  }

  async setPromotion(
    command: SetPromotionCommand,
    actor: FeesActorContext,
  ): Promise<PromotionDto> {
    const startDate = new Date(command.startDate);
    const endDate = new Date(command.endDate);
    const isActive = command.isActive ?? true;

    let existing: Promotion | null = null;
    if (command.id) {
      existing = await this.repository.findPromotionById(command.id);
      if (!existing) {
        throw new NotFoundError(
          `Promotion "${command.id}" was not found`,
          "PROMOTION_NOT_FOUND",
          { promotionId: command.id },
        );
      }
    }

    const promotion = Promotion.create({
      id: existing?.id ?? randomUUID(),
      billerId: command.billerId,
      startDate,
      endDate,
      isActive,
    });

    if (promotion.isActive) {
      const overlapping =
        await this.repository.findOverlappingActivePromotions(
          promotion.startDate,
          promotion.endDate,
          existing?.id,
        );

      if (overlapping.length > 0) {
        throw new ConflictError(
          "An active promotion already overlaps this date window; only one biller promotion can be active at a time",
          "OVERLAPPING_ACTIVE_PROMOTION",
          {
            conflictingPromotionId: overlapping[0].id,
            conflictingBillerId: overlapping[0].billerId,
          },
        );
      }
    }

    const saved = await this.repository.savePromotion(promotion);
    const dto = FeesCommissionsServiceImpl.toPromotionDto(saved);

    await this.auditLogger.record({
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      action: existing ? "PROMOTION_UPDATED" : "PROMOTION_CREATED",
      entityType: "Promotion",
      entityId: saved.id,
      oldValue: existing
        ? FeesCommissionsServiceImpl.toPromotionDto(existing)
        : undefined,
      newValue: dto,
      reason: actor.reason ?? "Admin configured promotion window",
    });

    return dto;
  }

  private static toFeeConfigDto(
    cfg: FeeConfiguration,
  ): FeeConfigurationDto {
    return {
      id: cfg.id,
      serviceId: cfg.serviceId,
      strategyType: cfg.strategyType,
      fixedFee: cfg.fixedFee ? cfg.fixedFee.toFixedString() : null,
      percentageRate: cfg.percentageRate
        ? cfg.percentageRate.toFixedString()
        : null,
      minFee: cfg.minFee ? cfg.minFee.toFixedString() : null,
      tierThreshold: cfg.tierThreshold
        ? cfg.tierThreshold.toFixedString()
        : null,
      feeUpToThreshold: cfg.feeUpToThreshold
        ? cfg.feeUpToThreshold.toFixedString()
        : null,
      feeAboveThreshold: cfg.feeAboveThreshold
        ? cfg.feeAboveThreshold.toFixedString()
        : null,
      isActive: cfg.isActive,
      createdAt: cfg.createdAt,
      updatedAt: cfg.updatedAt,
    };
  }

  private static toPromotionDto(promo: Promotion): PromotionDto {
    return {
      id: promo.id,
      billerId: promo.billerId,
      startDate: promo.startDate,
      endDate: promo.endDate,
      isActive: promo.isActive,
      createdAt: promo.createdAt,
      updatedAt: promo.updatedAt,
    };
  }
}
