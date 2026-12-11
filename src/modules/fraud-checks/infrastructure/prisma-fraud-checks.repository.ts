import { Injectable } from "@nestjs/common";
import { Prisma, type FraudBlock as PrismaFraudBlock } from "@prisma/client";
import { PrismaService } from "../../../infrastructure/database/prisma.service";
import { ConflictError, NotFoundError } from "../../../shared/errors";
import {
  ALL_FRAUD_SYSTEM_CONFIG_KEYS,
  FRAUD_SYSTEM_CONFIG_KEYS,
  type FraudChecksRepositoryPort,
  type ListFraudBlocksFilter,
} from "../application";
import {
  DEFAULT_FRAUD_RULE_VALUES,
  FraudBlock,
  FraudLimitsConfig,
  type FraudBlockType,
} from "../domain";

const LIMIT_CONFIG_DESCRIPTIONS: Record<string, string> = {
  [FRAUD_SYSTEM_CONFIG_KEYS.basicDailyLimit]:
    "Cumulative UTC daily payment cap for BASIC accounts in EGP",
  [FRAUD_SYSTEM_CONFIG_KEYS.verifiedDailyLimit]:
    "Cumulative UTC daily payment cap for VERIFIED accounts in EGP",
  [FRAUD_SYSTEM_CONFIG_KEYS.minPaymentAmount]:
    "Global minimum single bill payment amount in EGP",
  [FRAUD_SYSTEM_CONFIG_KEYS.maxPaymentAmount]:
    "Global maximum single bill payment amount in EGP",
  [FRAUD_SYSTEM_CONFIG_KEYS.velocityMaxAttempts]:
    "Maximum allowed payment attempts before velocity block triggers",
  [FRAUD_SYSTEM_CONFIG_KEYS.velocityWindowSeconds]:
    "Rolling window length in seconds for payment velocity checks",
  [FRAUD_SYSTEM_CONFIG_KEYS.velocityBlockMinutes]:
    "Duration in minutes of automated temporary velocity blocks",
};

@Injectable()
export class PrismaFraudChecksRepository implements FraudChecksRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async loadLimitsConfig(): Promise<FraudLimitsConfig> {
    const rows = await this.prisma.systemConfig.findMany({
      where: { key: { in: [...ALL_FRAUD_SYSTEM_CONFIG_KEYS] } },
    });
    const byKey = new Map(rows.map((row) => [row.key, row.value]));

    return FraudLimitsConfig.create({
      basicDailyLimit:
        byKey.get(FRAUD_SYSTEM_CONFIG_KEYS.basicDailyLimit) ??
        DEFAULT_FRAUD_RULE_VALUES.basicDailyLimit,
      verifiedDailyLimit:
        byKey.get(FRAUD_SYSTEM_CONFIG_KEYS.verifiedDailyLimit) ??
        DEFAULT_FRAUD_RULE_VALUES.verifiedDailyLimit,
      minPaymentAmount:
        byKey.get(FRAUD_SYSTEM_CONFIG_KEYS.minPaymentAmount) ??
        DEFAULT_FRAUD_RULE_VALUES.minPaymentAmount,
      maxPaymentAmount:
        byKey.get(FRAUD_SYSTEM_CONFIG_KEYS.maxPaymentAmount) ??
        DEFAULT_FRAUD_RULE_VALUES.maxPaymentAmount,
      velocityMaxAttempts: byKey.has(FRAUD_SYSTEM_CONFIG_KEYS.velocityMaxAttempts)
        ? Number(byKey.get(FRAUD_SYSTEM_CONFIG_KEYS.velocityMaxAttempts))
        : DEFAULT_FRAUD_RULE_VALUES.velocityMaxAttempts,
      velocityWindowSeconds: byKey.has(
        FRAUD_SYSTEM_CONFIG_KEYS.velocityWindowSeconds,
      )
        ? Number(byKey.get(FRAUD_SYSTEM_CONFIG_KEYS.velocityWindowSeconds))
        : DEFAULT_FRAUD_RULE_VALUES.velocityWindowSeconds,
      velocityBlockMinutes: byKey.has(
        FRAUD_SYSTEM_CONFIG_KEYS.velocityBlockMinutes,
      )
        ? Number(byKey.get(FRAUD_SYSTEM_CONFIG_KEYS.velocityBlockMinutes))
        : DEFAULT_FRAUD_RULE_VALUES.velocityBlockMinutes,
    });
  }

  async saveLimitsConfig(
    config: FraudLimitsConfig,
    updatedBy?: string,
  ): Promise<FraudLimitsConfig> {
    const entries: Array<[string, string]> = [
      [
        FRAUD_SYSTEM_CONFIG_KEYS.basicDailyLimit,
        config.basicDailyLimit.toFixedString(),
      ],
      [
        FRAUD_SYSTEM_CONFIG_KEYS.verifiedDailyLimit,
        config.verifiedDailyLimit.toFixedString(),
      ],
      [
        FRAUD_SYSTEM_CONFIG_KEYS.minPaymentAmount,
        config.minPaymentAmount.toFixedString(),
      ],
      [
        FRAUD_SYSTEM_CONFIG_KEYS.maxPaymentAmount,
        config.maxPaymentAmount.toFixedString(),
      ],
      [
        FRAUD_SYSTEM_CONFIG_KEYS.velocityMaxAttempts,
        String(config.velocityMaxAttempts),
      ],
      [
        FRAUD_SYSTEM_CONFIG_KEYS.velocityWindowSeconds,
        String(config.velocityWindowSeconds),
      ],
      [
        FRAUD_SYSTEM_CONFIG_KEYS.velocityBlockMinutes,
        String(config.velocityBlockMinutes),
      ],
    ];

    await this.prisma.$transaction(
      entries.map(([key, value]) =>
        this.prisma.systemConfig.upsert({
          where: { key },
          create: {
            key,
            value,
            description: LIMIT_CONFIG_DESCRIPTIONS[key] ?? null,
            updatedBy: updatedBy ?? null,
          },
          update: {
            value,
            updatedBy: updatedBy ?? null,
          },
        }),
      ),
    );

    return config;
  }

  async findEffectiveBlock(
    customerId: string,
    now: Date,
  ): Promise<FraudBlock | null> {
    const row = await this.prisma.fraudBlock.findFirst({
      where: {
        customerId,
        isActive: true,
        OR: [{ blockedUntil: null }, { blockedUntil: { gt: now } }],
      },
      orderBy: [{ blockType: "asc" }, { createdAt: "desc" }],
    });

    return row ? PrismaFraudChecksRepository.toDomainBlock(row) : null;
  }

  async findBlockById(id: string): Promise<FraudBlock | null> {
    const row = await this.prisma.fraudBlock.findUnique({
      where: { id },
    });
    return row ? PrismaFraudChecksRepository.toDomainBlock(row) : null;
  }

  async listBlocks(
    filter: ListFraudBlocksFilter = {},
    now: Date = new Date(),
  ): Promise<FraudBlock[]> {
    const where: Prisma.FraudBlockWhereInput = {};
    if (filter.customerId) {
      where.customerId = filter.customerId;
    }
    if (filter.activeOnly) {
      where.isActive = true;
      where.OR = [{ blockedUntil: null }, { blockedUntil: { gt: now } }];
    }

    const rows = await this.prisma.fraudBlock.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });

    return rows.map((row) => PrismaFraudChecksRepository.toDomainBlock(row));
  }

  async createBlock(block: FraudBlock): Promise<FraudBlock> {
    try {
      const saved = await this.prisma.fraudBlock.create({
        data: {
          id: block.id,
          customerId: block.customerId,
          blockType: block.blockType,
          reason: block.reason,
          blockedBy: block.blockedBy,
          blockedUntil: block.blockedUntil,
          isActive: block.isActive,
          createdAt: block.createdAt,
        },
      });
      return PrismaFraudChecksRepository.toDomainBlock(saved);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictError(
          `Fraud block "${block.id}" already exists`,
          "FRAUD_BLOCK_CONFLICT",
        );
      }
      throw error;
    }
  }

  async deactivateBlock(id: string, now: Date): Promise<FraudBlock> {
    try {
      const updated = await this.prisma.fraudBlock.update({
        where: { id },
        data: {
          isActive: false,
          updatedAt: now,
        },
      });
      return PrismaFraudChecksRepository.toDomainBlock(updated);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      ) {
        throw new NotFoundError(
          `Fraud block "${id}" was not found`,
          "FRAUD_BLOCK_NOT_FOUND",
        );
      }
      throw error;
    }
  }

  async countVelocityAttemptsSince(
    customerId: string,
    windowStart: Date,
    now: Date,
  ): Promise<number> {
    return this.prisma.velocityAttempt.count({
      where: {
        customerId,
        attemptedAt: {
          gte: windowStart,
          lte: now,
        },
      },
    });
  }

  async recordVelocityAttempt(
    customerId: string,
    attemptedAt: Date,
  ): Promise<void> {
    await this.prisma.velocityAttempt.create({
      data: {
        customerId,
        attemptedAt,
      },
    });
  }

  private static toDomainBlock(row: PrismaFraudBlock): FraudBlock {
    return FraudBlock.reconstitute({
      id: row.id,
      customerId: row.customerId,
      blockType: row.blockType as FraudBlockType,
      reason: row.reason,
      blockedBy: row.blockedBy,
      blockedUntil: row.blockedUntil,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
