import { Inject, Injectable } from "@nestjs/common";
import { Prisma, type FraudBlock as PrismaFraudBlock } from "@prisma/client";
import { PrismaService } from "../../../infrastructure/database/prisma.service";
import { ConflictError, NotFoundError } from "../../../shared/errors";
import {
  ALL_FRAUD_SYSTEM_CONFIG_KEYS,
  FRAUD_SYSTEM_CONFIG_KEYS,
  type FraudChecksRepositoryPort,
  type FraudEvaluationTxRepository,
  type ListFraudBlocksFilter,
  type PartialFraudLimitsUpdate,
  type UpdateFraudLimitsResult,
} from "../application";
import {
  DEFAULT_FRAUD_RULE_VALUES,
  FraudBlock,
  FraudLimitsConfig,
  type FraudBlockType,
} from "../domain";

type PrismaQueryable = PrismaService | Prisma.TransactionClient;

const FRAUD_LIMITS_LOCK_NAMESPACE = "system_configs:fraud_limits";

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
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
  ) {}

  async loadLimitsConfig(): Promise<FraudLimitsConfig> {
    return this.loadLimitsConfigWithClient(this.prisma);
  }

  async updateLimitsAtomically(
    patch: PartialFraudLimitsUpdate,
    computeNextConfig: (current: FraudLimitsConfig) => FraudLimitsConfig,
    updatedBy?: string,
  ): Promise<UpdateFraudLimitsResult> {
    return this.prisma.$transaction(
      async (tx) => {
        // Serialize fraud limit mutations so concurrent partial patches validate
        // against the latest committed config and never clobber untouched keys.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${FRAUD_LIMITS_LOCK_NAMESPACE}))`;

        const previous = await this.loadLimitsConfigWithClient(tx);
        const updated = computeNextConfig(previous);

        const partialEntries: Array<{
          provided: boolean;
          key: string;
          value: string;
        }> = [
          {
            provided: patch.basicDailyLimit !== undefined,
            key: FRAUD_SYSTEM_CONFIG_KEYS.basicDailyLimit,
            value: updated.basicDailyLimit.toFixedString(),
          },
          {
            provided: patch.verifiedDailyLimit !== undefined,
            key: FRAUD_SYSTEM_CONFIG_KEYS.verifiedDailyLimit,
            value: updated.verifiedDailyLimit.toFixedString(),
          },
          {
            provided: patch.minPaymentAmount !== undefined,
            key: FRAUD_SYSTEM_CONFIG_KEYS.minPaymentAmount,
            value: updated.minPaymentAmount.toFixedString(),
          },
          {
            provided: patch.maxPaymentAmount !== undefined,
            key: FRAUD_SYSTEM_CONFIG_KEYS.maxPaymentAmount,
            value: updated.maxPaymentAmount.toFixedString(),
          },
          {
            provided: patch.velocityMaxAttempts !== undefined,
            key: FRAUD_SYSTEM_CONFIG_KEYS.velocityMaxAttempts,
            value: String(updated.velocityMaxAttempts),
          },
          {
            provided: patch.velocityWindowSeconds !== undefined,
            key: FRAUD_SYSTEM_CONFIG_KEYS.velocityWindowSeconds,
            value: String(updated.velocityWindowSeconds),
          },
          {
            provided: patch.velocityBlockMinutes !== undefined,
            key: FRAUD_SYSTEM_CONFIG_KEYS.velocityBlockMinutes,
            value: String(updated.velocityBlockMinutes),
          },
        ];

        for (const entry of partialEntries) {
          if (!entry.provided) {
            continue;
          }

          await tx.systemConfig.upsert({
            where: { key: entry.key },
            create: {
              key: entry.key,
              value: entry.value,
              description: LIMIT_CONFIG_DESCRIPTIONS[entry.key] ?? null,
              updatedBy: updatedBy ?? null,
            },
            update: {
              value: entry.value,
              updatedBy: updatedBy ?? null,
            },
          });
        }

        return { previous, updated };
      },
      { maxWait: 5000, timeout: 10000 },
    );
  }

  async runEvaluationInCustomerLock<T>(
    customerId: string,
    callback: (txRepo: FraudEvaluationTxRepository) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        // Acquire a transaction-scoped per-customer advisory lock so concurrent
        // velocity reads, attempt inserts, and auto-blocks execute serially.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${customerId}))`;

        const txRepo: FraudEvaluationTxRepository = {
          loadLimitsConfig: () => this.loadLimitsConfigWithClient(tx),
          findEffectiveBlock: (id, now) =>
            this.findEffectiveBlockWithClient(tx, id, now),
          countVelocityAttemptsSince: (id, windowStart, now) =>
            this.countVelocityAttemptsWithClient(tx, id, windowStart, now),
          recordVelocityAttempt: (id, attemptedAt) =>
            this.recordVelocityAttemptWithClient(tx, id, attemptedAt),
          createBlock: (block) => this.createBlockWithClient(tx, block),
        };

        return callback(txRepo);
      },
      { maxWait: 5000, timeout: 10000 },
    );
  }

  async findEffectiveBlock(
    customerId: string,
    now: Date,
  ): Promise<FraudBlock | null> {
    return this.findEffectiveBlockWithClient(this.prisma, customerId, now);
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
    return this.createBlockWithClient(this.prisma, block);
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
    return this.countVelocityAttemptsWithClient(
      this.prisma,
      customerId,
      windowStart,
      now,
    );
  }

  async recordVelocityAttempt(
    customerId: string,
    attemptedAt: Date,
  ): Promise<void> {
    return this.recordVelocityAttemptWithClient(
      this.prisma,
      customerId,
      attemptedAt,
    );
  }

  private async loadLimitsConfigWithClient(
    client: PrismaQueryable,
  ): Promise<FraudLimitsConfig> {
    const rows = await client.systemConfig.findMany({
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

  private async findEffectiveBlockWithClient(
    client: PrismaQueryable,
    customerId: string,
    now: Date,
  ): Promise<FraudBlock | null> {
    const row = await client.fraudBlock.findFirst({
      where: {
        customerId,
        isActive: true,
        OR: [{ blockedUntil: null }, { blockedUntil: { gt: now } }],
      },
      orderBy: [{ blockType: "asc" }, { createdAt: "desc" }],
    });

    return row ? PrismaFraudChecksRepository.toDomainBlock(row) : null;
  }

  private async countVelocityAttemptsWithClient(
    client: PrismaQueryable,
    customerId: string,
    windowStart: Date,
    now: Date,
  ): Promise<number> {
    return client.velocityAttempt.count({
      where: {
        customerId,
        attemptedAt: {
          gte: windowStart,
          lte: now,
        },
      },
    });
  }

  private async recordVelocityAttemptWithClient(
    client: PrismaQueryable,
    customerId: string,
    attemptedAt: Date,
  ): Promise<void> {
    await client.velocityAttempt.create({
      data: {
        customerId,
        attemptedAt,
      },
    });
  }

  private async createBlockWithClient(
    client: PrismaQueryable,
    block: FraudBlock,
  ): Promise<FraudBlock> {
    try {
      const saved = await client.fraudBlock.create({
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
