import type { FeeConfiguration, Promotion } from "../domain";

export const FEES_COMMISSIONS_REPOSITORY = Symbol(
  "FEES_COMMISSIONS_REPOSITORY",
);

export interface FeesCommissionsRepositoryPort {
  findActiveFeeConfigByServiceId(
    serviceId: string,
  ): Promise<FeeConfiguration | null>;
  findAllActiveFeeConfigs(): Promise<FeeConfiguration[]>;
  upsertFeeConfigForService(config: FeeConfiguration): Promise<FeeConfiguration>;
  findEffectivePromotionForBiller(
    billerId: string,
    at: Date,
  ): Promise<Promotion | null>;
  findAllPromotions(): Promise<Promotion[]>;
  findPromotionById(id: string): Promise<Promotion | null>;
  findOverlappingActivePromotions(
    startDate: Date,
    endDate: Date,
    excludePromotionId?: string,
  ): Promise<Promotion[]>;
  savePromotion(promotion: Promotion): Promise<Promotion>;
  getSystemConfigValue(key: string): Promise<string | null>;
}
