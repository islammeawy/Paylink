import { Inject, Injectable } from "@nestjs/common";
import {
  Prisma,
  type FeeConfiguration as PrismaFeeConfiguration,
  type Promotion as PrismaPromotion,
} from "@prisma/client";
import { PrismaService } from "../../../infrastructure/database/prisma.service";
import { ConflictError, NotFoundError } from "../../../shared/errors";
import type { FeesCommissionsRepositoryPort } from "../application";
import {
  FeeConfiguration,
  Promotion,
  type FeeStrategyType,
} from "../domain";

@Injectable()
export class PrismaFeesCommissionsRepository
  implements FeesCommissionsRepositoryPort
{
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
  ) {}

  async findActiveFeeConfigByServiceId(
    serviceId: string,
  ): Promise<FeeConfiguration | null> {
    const row = await this.prisma.feeConfiguration.findFirst({
      where: { serviceId, isActive: true },
      orderBy: { createdAt: "desc" },
    });
    return row
      ? PrismaFeesCommissionsRepository.toDomainFeeConfig(row)
      : null;
  }

  async findAllActiveFeeConfigs(): Promise<FeeConfiguration[]> {
    const rows = await this.prisma.feeConfiguration.findMany({
      where: { isActive: true },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((row) =>
      PrismaFeesCommissionsRepository.toDomainFeeConfig(row),
    );
  }

  async upsertFeeConfigForService(
    config: FeeConfiguration,
  ): Promise<FeeConfiguration> {
    try {
      const saved = await this.prisma.$transaction(async (tx) => {
        await tx.feeConfiguration.updateMany({
          where: { serviceId: config.serviceId, isActive: true },
          data: { isActive: false },
        });

        return tx.feeConfiguration.create({
          data: {
            id: config.id,
            serviceId: config.serviceId,
            strategyType: config.strategyType,
            fixedFee: PrismaFeesCommissionsRepository.toPrismaDecimal(
              config.fixedFee?.toFixedString(4),
            ),
            percentageRate: PrismaFeesCommissionsRepository.toPrismaDecimal(
              config.percentageRate?.toFixedString(4),
            ),
            minFee: PrismaFeesCommissionsRepository.toPrismaDecimal(
              config.minFee?.toFixedString(4),
            ),
            tierThreshold: PrismaFeesCommissionsRepository.toPrismaDecimal(
              config.tierThreshold?.toFixedString(4),
            ),
            feeUpToThreshold: PrismaFeesCommissionsRepository.toPrismaDecimal(
              config.feeUpToThreshold?.toFixedString(4),
            ),
            feeAboveThreshold: PrismaFeesCommissionsRepository.toPrismaDecimal(
              config.feeAboveThreshold?.toFixedString(4),
            ),
            isActive: config.isActive,
          },
        });
      });

      return PrismaFeesCommissionsRepository.toDomainFeeConfig(saved);
    } catch (error) {
      PrismaFeesCommissionsRepository.rethrowKnownError(error, {
        serviceId: config.serviceId,
        foreignKeyMessage: `Biller service "${config.serviceId}" was not found`,
      });
    }
  }

  async findEffectivePromotionForBiller(
    billerId: string,
    at: Date,
  ): Promise<Promotion | null> {
    const row = await this.prisma.promotion.findFirst({
      where: {
        billerId,
        isActive: true,
        startDate: { lte: at },
        endDate: { gte: at },
      },
      orderBy: { createdAt: "desc" },
    });

    return row ? PrismaFeesCommissionsRepository.toDomainPromotion(row) : null;
  }

  async findAllPromotions(): Promise<Promotion[]> {
    const rows = await this.prisma.promotion.findMany({
      orderBy: { startDate: "desc" },
    });
    return rows.map((row) =>
      PrismaFeesCommissionsRepository.toDomainPromotion(row),
    );
  }

  async findPromotionById(id: string): Promise<Promotion | null> {
    const row = await this.prisma.promotion.findUnique({ where: { id } });
    return row ? PrismaFeesCommissionsRepository.toDomainPromotion(row) : null;
  }

  async findOverlappingActivePromotions(
    startDate: Date,
    endDate: Date,
    excludePromotionId?: string,
  ): Promise<Promotion[]> {
    const rows = await this.prisma.promotion.findMany({
      where: {
        isActive: true,
        startDate: { lte: endDate },
        endDate: { gte: startDate },
        ...(excludePromotionId ? { id: { not: excludePromotionId } } : {}),
      },
    });

    return rows.map((row) =>
      PrismaFeesCommissionsRepository.toDomainPromotion(row),
    );
  }

  async savePromotion(promotion: Promotion): Promise<Promotion> {
    try {
      const saved = await this.prisma.promotion.upsert({
        where: { id: promotion.id },
        create: {
          id: promotion.id,
          billerId: promotion.billerId,
          startDate: promotion.startDate,
          endDate: promotion.endDate,
          isActive: promotion.isActive,
        },
        update: {
          billerId: promotion.billerId,
          startDate: promotion.startDate,
          endDate: promotion.endDate,
          isActive: promotion.isActive,
        },
      });

      return PrismaFeesCommissionsRepository.toDomainPromotion(saved);
    } catch (error) {
      PrismaFeesCommissionsRepository.rethrowKnownError(error, {
        billerId: promotion.billerId,
        foreignKeyMessage: `Biller "${promotion.billerId}" was not found`,
      });
    }
  }

  async getSystemConfigValue(key: string): Promise<string | null> {
    const row = await this.prisma.systemConfig.findUnique({ where: { key } });
    return row ? row.value : null;
  }

  private static rethrowKnownError(
    error: unknown,
    context: {
      serviceId?: string;
      billerId?: string;
      foreignKeyMessage: string;
    },
  ): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        throw new ConflictError(
          "Duplicate fee or promotion configuration conflict",
          "FEES_CONFIGURATION_CONFLICT",
          context,
        );
      }
      if (error.code === "P2003") {
        throw new NotFoundError(
          context.foreignKeyMessage,
          "REFERENCED_ENTITY_NOT_FOUND",
          context,
        );
      }
    }
    throw error;
  }

  private static toPrismaDecimal(
    value?: string,
  ): Prisma.Decimal | null {
    return value !== undefined ? new Prisma.Decimal(value) : null;
  }

  private static toDomainFeeConfig(
    row: PrismaFeeConfiguration,
  ): FeeConfiguration {
    return FeeConfiguration.reconstitute({
      id: row.id,
      serviceId: row.serviceId,
      strategyType: row.strategyType as FeeStrategyType,
      fixedFee: row.fixedFee?.toString() ?? null,
      percentageRate: row.percentageRate?.toString() ?? null,
      minFee: row.minFee?.toString() ?? null,
      tierThreshold: row.tierThreshold?.toString() ?? null,
      feeUpToThreshold: row.feeUpToThreshold?.toString() ?? null,
      feeAboveThreshold: row.feeAboveThreshold?.toString() ?? null,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }

  private static toDomainPromotion(row: PrismaPromotion): Promotion {
    return Promotion.reconstitute({
      id: row.id,
      billerId: row.billerId,
      startDate: row.startDate,
      endDate: row.endDate,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
