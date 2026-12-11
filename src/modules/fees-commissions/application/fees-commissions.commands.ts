import type { FeeStrategyType } from "./fee-calculator.port";

export interface FeesActorContext {
  actorId: string;
  actorRole: string;
  reason?: string;
}

export interface FeeConfigurationDto {
  id: string;
  serviceId: string;
  strategyType: FeeStrategyType;
  fixedFee: string | null;
  percentageRate: string | null;
  minFee: string | null;
  tierThreshold: string | null;
  feeUpToThreshold: string | null;
  feeAboveThreshold: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UpsertFeeConfigCommand {
  strategyType: FeeStrategyType;
  fixedFee?: string | null;
  percentageRate?: string | null;
  minFee?: string | null;
  tierThreshold?: string | null;
  feeUpToThreshold?: string | null;
  feeAboveThreshold?: string | null;
}

export interface PromotionDto {
  id: string;
  billerId: string;
  startDate: Date;
  endDate: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SetPromotionCommand {
  id?: string;
  billerId: string;
  startDate: Date | string;
  endDate: Date | string;
  isActive?: boolean;
}
