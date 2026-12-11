import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { AUDIT_LOGGER_PORT, type AuditLoggerPort } from "../../../shared/audit";
import { NotFoundError, ValidationError } from "../../../shared/errors";
import {
  FraudBlock,
  FraudEvaluationEngine,
  FraudLimitsConfig,
  getRollingWindowStart,
} from "../domain";
import type {
  AccountBlockStatus,
  FraudCheckResult,
  FraudChecker,
  FraudEvaluationContext,
} from "./fraud-checker.port";
import type {
  ActorContext,
  CreateFraudBlockInput,
  FraudBlockResponse,
  FraudLimitsResponse,
  UpdateFraudLimitsInput,
} from "./fraud-checks.commands";
import {
  FRAUD_CHECKS_REPOSITORY,
  type FraudChecksRepositoryPort,
  type ListFraudBlocksFilter,
} from "./fraud-checks.repository.port";

function toLimitsResponse(config: FraudLimitsConfig): FraudLimitsResponse {
  return {
    basicDailyLimit: config.basicDailyLimit.toFixedString(),
    verifiedDailyLimit: config.verifiedDailyLimit.toFixedString(),
    minPaymentAmount: config.minPaymentAmount.toFixedString(),
    maxPaymentAmount: config.maxPaymentAmount.toFixedString(),
    velocityMaxAttempts: config.velocityMaxAttempts,
    velocityWindowSeconds: config.velocityWindowSeconds,
    velocityBlockMinutes: config.velocityBlockMinutes,
  };
}

function toBlockResponse(block: FraudBlock): FraudBlockResponse {
  return {
    id: block.id,
    customerId: block.customerId,
    blockType: block.blockType,
    reason: block.reason,
    blockedBy: block.blockedBy,
    blockedUntil: block.blockedUntil,
    isActive: block.isActive,
    createdAt: block.createdAt,
    updatedAt: block.updatedAt,
  };
}

/**
 * Application service owning Student 2's Fraud Checks public port (`FraudChecker`)
 * and runtime administration use cases.
 */
@Injectable()
export class FraudChecksServiceImpl implements FraudChecker {
  private readonly engine = new FraudEvaluationEngine();

  constructor(
    @Inject(FRAUD_CHECKS_REPOSITORY)
    private readonly repo: FraudChecksRepositoryPort,
    // TODO(audit): Swap ConsoleAuditLogger binding for shared DB audit_logs adapter
    // inside a single transaction once Student 1/4 add the shared `audit_logs` table.
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  async evaluate(context: FraudEvaluationContext): Promise<FraudCheckResult> {
    const customerId = context.customerId?.trim();
    if (!customerId) {
      throw new ValidationError("customerId is required", "INVALID_FRAUD_INPUT");
    }

    const now = context.now ?? new Date();
    if (Number.isNaN(now.getTime())) {
      throw new ValidationError("Evaluation timestamp must be valid", "INVALID_TIMESTAMP");
    }

    const rules = await this.repo.loadLimitsConfig();
    const activeBlock = await this.repo.findEffectiveBlock(customerId, now);

    let recentAttemptsInWindow = 0;
    if (!activeBlock && !context.isIdempotentReplay) {
      const windowStart = getRollingWindowStart(now, rules.velocityWindowSeconds);
      recentAttemptsInWindow = await this.repo.countVelocityAttemptsSince(
        customerId,
        windowStart,
        now,
      );
    }

    const decision = this.engine.evaluate({
      customerId,
      userTier: context.userTier,
      billAmount: context.billAmount,
      dailyUsedAmount: context.dailyUsedAmount,
      activeBlock,
      recentAttemptsInWindow,
      isIdempotentReplay: context.isIdempotentReplay,
      rules,
      now,
    });

    if (decision.shouldRecordVelocityAttempt) {
      await this.repo.recordVelocityAttempt(customerId, now);
    }

    if (decision.shouldTriggerVelocityBlock && decision.blockedUntil) {
      const autoBlock = FraudBlock.create({
        id: randomUUID(),
        customerId,
        blockType: "VELOCITY",
        reason:
          decision.message ??
          `More than ${rules.velocityMaxAttempts} payments within ${rules.velocityWindowSeconds} seconds`,
        blockedBy: "SYSTEM",
        blockedUntil: decision.blockedUntil,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });

      const savedBlock = await this.repo.createBlock(autoBlock);
      await this.auditLogger.record({
        actorId: "system",
        actorRole: "SYSTEM",
        action: "VELOCITY_AUTO_BLOCK",
        entityType: "FraudBlock",
        entityId: savedBlock.id,
        newValue: toBlockResponse(savedBlock),
        reason: savedBlock.reason,
        timestamp: now,
      });
    }

    return {
      allowed: decision.allowed,
      ...(decision.reasonCode ? { reasonCode: decision.reasonCode } : {}),
      ...(decision.message ? { message: decision.message } : {}),
      ...(decision.remainingDailyLimit
        ? { remainingDailyLimit: decision.remainingDailyLimit.toFixedString() }
        : {}),
      ...(decision.blockedUntil ? { blockedUntil: decision.blockedUntil } : {}),
    };
  }

  async isAccountBlocked(
    customerId: string,
    now: Date = new Date(),
  ): Promise<AccountBlockStatus> {
    const normalizedCustomerId = customerId?.trim();
    if (!normalizedCustomerId) {
      throw new ValidationError("customerId is required", "INVALID_FRAUD_INPUT");
    }
    if (Number.isNaN(now.getTime())) {
      throw new ValidationError("Evaluation timestamp must be valid", "INVALID_TIMESTAMP");
    }

    const block = await this.repo.findEffectiveBlock(normalizedCustomerId, now);
    if (!block || !block.isEffectiveAt(now)) {
      return {
        customerId: normalizedCustomerId,
        isBlocked: false,
      };
    }

    return {
      customerId: block.customerId,
      isBlocked: true,
      blockType: block.blockType,
      reason: block.reason,
      ...(block.blockedUntil ? { blockedUntil: block.blockedUntil } : {}),
    };
  }

  async getLimits(): Promise<FraudLimitsResponse> {
    const config = await this.repo.loadLimitsConfig();
    return toLimitsResponse(config);
  }

  async updateLimits(
    input: UpdateFraudLimitsInput,
    actor: ActorContext,
  ): Promise<FraudLimitsResponse> {
    const current = await this.repo.loadLimitsConfig();

    const nextConfig = FraudLimitsConfig.create({
      basicDailyLimit: input.basicDailyLimit ?? current.basicDailyLimit,
      verifiedDailyLimit: input.verifiedDailyLimit ?? current.verifiedDailyLimit,
      minPaymentAmount: input.minPaymentAmount ?? current.minPaymentAmount,
      maxPaymentAmount: input.maxPaymentAmount ?? current.maxPaymentAmount,
      velocityMaxAttempts:
        input.velocityMaxAttempts ?? current.velocityMaxAttempts,
      velocityWindowSeconds:
        input.velocityWindowSeconds ?? current.velocityWindowSeconds,
      velocityBlockMinutes:
        input.velocityBlockMinutes ?? current.velocityBlockMinutes,
    });

    const saved = await this.repo.saveLimitsConfig(nextConfig, actor.actorId);
    const oldValue = toLimitsResponse(current);
    const newValue = toLimitsResponse(saved);

    await this.auditLogger.record({
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      action: "UPDATE_FRAUD_LIMITS",
      entityType: "SystemConfig",
      entityId: "fraud_limits",
      oldValue,
      newValue,
      reason: actor.reason ?? input.reason,
    });

    return newValue;
  }

  async listBlocks(filter?: ListFraudBlocksFilter): Promise<FraudBlockResponse[]> {
    const blocks = await this.repo.listBlocks(filter, new Date());
    return blocks.map(toBlockResponse);
  }

  async blockCustomer(
    input: CreateFraudBlockInput,
    actor: ActorContext,
  ): Promise<FraudBlockResponse> {
    let blockedUntil: Date | null = null;
    if (input.blockedUntil !== undefined && input.blockedUntil !== null) {
      blockedUntil =
        input.blockedUntil instanceof Date
          ? input.blockedUntil
          : new Date(input.blockedUntil);
      if (Number.isNaN(blockedUntil.getTime())) {
        throw new ValidationError(
          "blockedUntil must be a valid ISO timestamp",
          "INVALID_FRAUD_BLOCK",
        );
      }
    }

    const now = new Date();
    const block = FraudBlock.create({
      id: randomUUID(),
      customerId: input.customerId,
      blockType: input.blockType ?? "MANUAL",
      reason: input.reason,
      blockedBy: actor.actorId,
      blockedUntil,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    const saved = await this.repo.createBlock(block);
    const response = toBlockResponse(saved);

    await this.auditLogger.record({
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      action: "BLOCK_CUSTOMER",
      entityType: "FraudBlock",
      entityId: saved.id,
      newValue: response,
      reason: actor.reason ?? saved.reason,
      timestamp: now,
    });

    return response;
  }

  async unblockCustomer(
    blockId: string,
    actor: ActorContext,
  ): Promise<FraudBlockResponse> {
    const normalizedId = blockId?.trim();
    if (!normalizedId) {
      throw new ValidationError("Block id is required", "INVALID_FRAUD_BLOCK");
    }

    const existing = await this.repo.findBlockById(normalizedId);
    if (!existing) {
      throw new NotFoundError(
        `Fraud block "${normalizedId}" was not found`,
        "FRAUD_BLOCK_NOT_FOUND",
      );
    }

    const now = new Date();
    const deactivated = await this.repo.deactivateBlock(normalizedId, now);
    const response = toBlockResponse(deactivated);

    await this.auditLogger.record({
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      action: "UNBLOCK_CUSTOMER",
      entityType: "FraudBlock",
      entityId: deactivated.id,
      oldValue: toBlockResponse(existing),
      newValue: response,
      reason: actor.reason ?? "Admin/support unblocked customer",
      timestamp: now,
    });

    return response;
  }
}
