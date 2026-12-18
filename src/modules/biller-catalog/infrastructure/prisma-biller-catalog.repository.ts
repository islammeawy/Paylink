import { Inject, Injectable } from "@nestjs/common";
import {
  Prisma,
  type BillerCategory as PrismaBillerCategory,
  type Biller as PrismaBiller,
  type BillerService as PrismaBillerService,
} from "@prisma/client";
import { PrismaService } from "../../../infrastructure/database/prisma.service";
import { ConflictError } from "../../../shared/errors";
import type {
  BillerCatalogRepositoryPort,
  BillerServiceWithParentRecord,
  BillerWithServicesRecord,
} from "../application";
import {
  Biller,
  BillerServiceEntity,
  type BillerCategory,
  type InputFieldSchema,
} from "../domain";

@Injectable()
export class PrismaBillerCatalogRepository
  implements BillerCatalogRepositoryPort
{
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
  ) {}

  async findAllBillers(options?: {
    activeOnly?: boolean;
  }): Promise<BillerWithServicesRecord[]> {
    const activeOnly = Boolean(options?.activeOnly);

    const rows = await this.prisma.biller.findMany({
      where: activeOnly ? { isActive: true } : undefined,
      include: {
        services: {
          where: activeOnly ? { isActive: true } : undefined,
          orderBy: { serviceCode: "asc" },
        },
      },
      orderBy: { code: "asc" },
    });

    return rows.map((row) => ({
      biller: PrismaBillerCatalogRepository.toDomainBiller(row),
      services: row.services.map((svc) =>
        PrismaBillerCatalogRepository.toDomainService(svc),
      ),
    }));
  }

  async findBillerById(id: string): Promise<Biller | null> {
    const row = await this.prisma.biller.findUnique({ where: { id } });
    return row ? PrismaBillerCatalogRepository.toDomainBiller(row) : null;
  }

  async findBillerByCode(code: string): Promise<Biller | null> {
    const row = await this.prisma.biller.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    return row ? PrismaBillerCatalogRepository.toDomainBiller(row) : null;
  }

  async saveBiller(biller: Biller): Promise<Biller> {
    try {
      const saved = await this.prisma.biller.upsert({
        where: { id: biller.id },
        create: {
          id: biller.id,
          code: biller.code,
          name: biller.name,
          protocol: biller.protocol,
          isActive: biller.isActive,
        },
        update: {
          name: biller.name,
          protocol: biller.protocol,
          isActive: biller.isActive,
        },
      });

      return PrismaBillerCatalogRepository.toDomainBiller(saved);
    } catch (error) {
      PrismaBillerCatalogRepository.rethrowUniqueConstraint(
        error,
        `Biller with code "${biller.code}" already exists`,
        "BILLER_ALREADY_EXISTS",
        { billerCode: biller.code },
      );
    }
  }

  async findServiceById(
    serviceId: string,
  ): Promise<BillerServiceWithParentRecord | null> {
    const row = await this.prisma.billerService.findUnique({
      where: { id: serviceId },
      include: { biller: true },
    });

    if (!row) {
      return null;
    }

    return {
      biller: PrismaBillerCatalogRepository.toDomainBiller(row.biller),
      service: PrismaBillerCatalogRepository.toDomainService(row),
    };
  }

  async findServiceByCode(
    billerCode: string,
    serviceCode: string,
  ): Promise<BillerServiceWithParentRecord | null> {
    const row = await this.prisma.billerService.findFirst({
      where: {
        serviceCode: serviceCode.trim().toUpperCase(),
        biller: {
          code: billerCode.trim().toUpperCase(),
        },
      },
      include: { biller: true },
    });

    if (!row) {
      return null;
    }

    return {
      biller: PrismaBillerCatalogRepository.toDomainBiller(row.biller),
      service: PrismaBillerCatalogRepository.toDomainService(row),
    };
  }

  async findServiceByBillerAndCode(
    billerId: string,
    serviceCode: string,
  ): Promise<BillerServiceEntity | null> {
    const row = await this.prisma.billerService.findUnique({
      where: {
        billerId_serviceCode: {
          billerId,
          serviceCode: serviceCode.trim().toUpperCase(),
        },
      },
    });

    return row ? PrismaBillerCatalogRepository.toDomainService(row) : null;
  }

  async saveService(
    service: BillerServiceEntity,
  ): Promise<BillerServiceEntity> {
    const inputFieldsJson =
      service.inputFields as unknown as Prisma.InputJsonValue;

    try {
      const saved = await this.prisma.billerService.upsert({
        where: { id: service.id },
        create: {
          id: service.id,
          billerId: service.billerId,
          serviceCode: service.serviceCode,
          name: service.name,
          category: service.category as PrismaBillerCategory,
          minAmount: new Prisma.Decimal(service.minAmount.toFixedString(4)),
          maxAmount: new Prisma.Decimal(service.maxAmount.toFixedString(4)),
          inputFields: inputFieldsJson,
          isActive: service.isActive,
        },
        update: {
          name: service.name,
          category: service.category as PrismaBillerCategory,
          minAmount: new Prisma.Decimal(service.minAmount.toFixedString(4)),
          maxAmount: new Prisma.Decimal(service.maxAmount.toFixedString(4)),
          inputFields: inputFieldsJson,
          isActive: service.isActive,
        },
      });

      return PrismaBillerCatalogRepository.toDomainService(saved);
    } catch (error) {
      PrismaBillerCatalogRepository.rethrowUniqueConstraint(
        error,
        `Service "${service.serviceCode}" already exists for biller "${service.billerId}"`,
        "BILLER_SERVICE_ALREADY_EXISTS",
        { billerId: service.billerId, serviceCode: service.serviceCode },
      );
    }
  }

  private static rethrowUniqueConstraint(
    error: unknown,
    message: string,
    code: string,
    details: Record<string, unknown>,
  ): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new ConflictError(message, code, details);
    }
    throw error;
  }

  private static toDomainBiller(row: PrismaBiller): Biller {
    return Biller.reconstitute({
      id: row.id,
      code: row.code,
      name: row.name,
      protocol: row.protocol,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }

  private static toDomainService(row: PrismaBillerService): BillerServiceEntity {
    const parsedFields = Array.isArray(row.inputFields)
      ? (row.inputFields as unknown as InputFieldSchema[])
      : [];

    return BillerServiceEntity.reconstitute({
      id: row.id,
      billerId: row.billerId,
      serviceCode: row.serviceCode,
      name: row.name,
      category: row.category as BillerCategory,
      minAmount: row.minAmount.toString(),
      maxAmount: row.maxAmount.toString(),
      inputFields: parsedFields,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
