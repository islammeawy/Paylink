import type { FraudBlockType } from "./fraud-checker.port";

export interface ActorContext {
  actorId: string;
  actorRole: string;
  reason?: string;
}

export interface UpdateFraudLimitsInput {
  basicDailyLimit?: string;
  verifiedDailyLimit?: string;
  minPaymentAmount?: string;
  maxPaymentAmount?: string;
  velocityMaxAttempts?: number;
  velocityWindowSeconds?: number;
  velocityBlockMinutes?: number;
  reason?: string;
}

export interface CreateFraudBlockInput {
  customerId: string;
  blockType?: FraudBlockType;
  reason: string;
  blockedUntil?: string | Date;
}

export interface FraudLimitsResponse {
  basicDailyLimit: string;
  verifiedDailyLimit: string;
  minPaymentAmount: string;
  maxPaymentAmount: string;
  velocityMaxAttempts: number;
  velocityWindowSeconds: number;
  velocityBlockMinutes: number;
}

export interface FraudBlockResponse {
  id: string;
  customerId: string;
  blockType: FraudBlockType;
  reason: string;
  blockedBy: string | null;
  blockedUntil: Date | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
