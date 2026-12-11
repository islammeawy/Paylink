import type { AuditLoggerPort } from "../../../src/shared/audit";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../../../src/shared/errors";
import { FeeConfiguration, Promotion } from "../../../src/modules/fees-commissions/domain";
import {
  FeesCommissionsServiceImpl,
  type FeesActorContext,
  type FeesCommissionsRepositoryPort,
} from "../../../src/modules/fees-commissions/application";

class InMemoryFeesRepo implements FeesCommissionsRepositoryPort {
  public readonly configs = new Map<string, FeeConfiguration>();
  public readonly promotions = new Map<string, Promotion>();
  public readonly systemConfigs = new Map<string, string>();

  async findActiveFeeConfigByServiceId(
    serviceId: string,
  ): Promise<FeeConfiguration | null> {
    for (const cfg of this.configs.values()) {
      if (cfg.serviceId === serviceId && cfg.isActive) {
        return cfg;
      }
    }
    return null;
  }

  async findAllActiveFeeConfigs(): Promise<FeeConfiguration[]> {
    return [...this.configs.values()].filter((c) => c.isActive);
  }

  async upsertFeeConfigForService(
    config: FeeConfiguration,
  ): Promise<FeeConfiguration> {
    for (const [id, existing] of this.configs.entries()) {
      if (existing.serviceId === config.serviceId && existing.isActive) {
        this.configs.set(
          id,
          FeeConfiguration.reconstitute({
            id: existing.id,
            serviceId: existing.serviceId,
            strategyType: existing.strategyType,
            fixedFee: existing.fixedFee,
            percentageRate: existing.percentageRate,
            minFee: existing.minFee,
            tierThreshold: existing.tierThreshold,
            feeUpToThreshold: existing.feeUpToThreshold,
            feeAboveThreshold: existing.feeAboveThreshold,
            isActive: false,
          }),
        );
      }
    }
    this.configs.set(config.id, config);
    return config;
  }

  async findEffectivePromotionForBiller(
    billerId: string,
    at: Date,
  ): Promise<Promotion | null> {
    for (const promo of this.promotions.values()) {
      if (promo.isEffectiveForBiller(billerId, at)) {
        return promo;
      }
    }
    return null;
  }

  async findAllPromotions(): Promise<Promotion[]> {
    return [...this.promotions.values()];
  }

  async findPromotionById(id: string): Promise<Promotion | null> {
    return this.promotions.get(id) ?? null;
  }

  async findOverlappingActivePromotions(
    startDate: Date,
    endDate: Date,
    excludePromotionId?: string,
  ): Promise<Promotion[]> {
    return [...this.promotions.values()].filter(
      (promo) =>
        promo.isActive &&
        promo.id !== excludePromotionId &&
        promo.overlaps(startDate, endDate),
    );
  }

  async savePromotion(promotion: Promotion): Promise<Promotion> {
    this.promotions.set(promotion.id, promotion);
    return promotion;
  }

  async getSystemConfigValue(key: string): Promise<string | null> {
    return this.systemConfigs.get(key) ?? null;
  }
}

describe("FeesCommissionsServiceImpl (Application Use Cases)", () => {
  let repo: InMemoryFeesRepo;
  let auditLogger: jest.Mocked<AuditLoggerPort>;
  let service: FeesCommissionsServiceImpl;

  const adminActor: FeesActorContext = {
    actorId: "admin-1",
    actorRole: "ADMIN",
  };

  beforeEach(() => {
    repo = new InMemoryFeesRepo();
    auditLogger = { record: jest.fn().mockResolvedValue(undefined) };
    service = new FeesCommissionsServiceImpl(repo, auditLogger);
  });

  it("calculates service fee, promo waiver, and agent commission from runtime config", async () => {
    await service.upsertFeeConfiguration(
      "svc-elec",
      { strategyType: "FIXED", fixedFee: "2.50" },
      adminActor,
    );

    const quote = await service.calculateFee({
      billerId: "biller-elec",
      serviceId: "svc-elec",
      billAmount: "350.00",
      at: new Date("2026-12-10T12:00:00Z"),
    });
    expect(quote).toEqual({
      billAmount: "350.00",
      feeAmount: "2.50",
      totalAmount: "352.50",
      strategyType: "FIXED",
      promotionApplied: false,
      roundingMode: "HALF_UP",
    });

    const promo = await service.setPromotion(
      {
        billerId: "biller-elec",
        startDate: "2026-12-01T00:00:00Z",
        endDate: "2026-12-31T23:59:59Z",
      },
      adminActor,
    );

    const promoQuote = await service.calculateFee({
      billerId: "biller-elec",
      serviceId: "svc-elec",
      billAmount: "350.00",
      at: new Date("2026-12-15T12:00:00Z"),
    });
    expect(promoQuote.feeAmount).toBe("0.00");
    expect(promoQuote.promotionApplied).toBe(true);
    expect(promoQuote.promotionId).toBe(promo.id);

    const commission = await service.calculateAgentCommission({
      feeAmount: "1.52",
    });
    expect(commission).toEqual({
      feeAmount: "1.52",
      commissionRate: "40",
      commissionAmount: "0.61",
      roundingMode: "HALF_UP",
    });

    repo.systemConfigs.set("fees.agent_commission_rate", "50");
    const customCommission = await service.calculateAgentCommission({
      feeAmount: "2.50",
    });
    expect(customCommission.commissionAmount).toBe("1.25");
  });

  it("enforces max one overlapping active promotion and validates negative fees / dates", async () => {
    await service.setPromotion(
      {
        billerId: "biller-elec",
        startDate: "2026-12-01T00:00:00Z",
        endDate: "2026-12-15T00:00:00Z",
      },
      adminActor,
    );

    await expect(
      service.setPromotion(
        {
          billerId: "biller-aqua",
          startDate: "2026-12-10T00:00:00Z",
          endDate: "2026-12-20T00:00:00Z",
        },
        adminActor,
      ),
    ).rejects.toThrow(ConflictError);

    await expect(
      service.upsertFeeConfiguration(
        "svc-elec",
        { strategyType: "FIXED", fixedFee: "-1.00" },
        adminActor,
      ),
    ).rejects.toThrow(ValidationError);

    await expect(
      service.calculateFee({
        billerId: "missing",
        serviceId: "missing-svc",
        billAmount: "100.00",
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it("lists configs & promotions, supports updating existing promotion, and logs audits", async () => {
    await service.upsertFeeConfiguration(
      "svc-1",
      { strategyType: "FIXED", fixedFee: "2.50" },
      adminActor,
    );
    await service.upsertFeeConfiguration(
      "svc-1",
      { strategyType: "FIXED", fixedFee: "3.00" },
      adminActor,
    );

    const activeConfigs = await service.listFeeConfigurations();
    expect(activeConfigs).toHaveLength(1);
    expect(activeConfigs[0].fixedFee).toBe("3.00");

    const promo = await service.setPromotion(
      {
        billerId: "b1",
        startDate: "2026-12-01T00:00:00Z",
        endDate: "2026-12-10T00:00:00Z",
      },
      adminActor,
    );
    const updatedPromo = await service.setPromotion(
      {
        id: promo.id,
        billerId: "b1",
        startDate: "2026-12-01T00:00:00Z",
        endDate: "2026-12-10T00:00:00Z",
        isActive: false,
      },
      adminActor,
    );
    expect(updatedPromo.isActive).toBe(false);
    expect(await service.listPromotions()).toHaveLength(1);
    expect(auditLogger.record).toHaveBeenCalledTimes(4);
  });
});
