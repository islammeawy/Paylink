import { FraudBlock, FraudLimitsConfig } from "../domain";

export const FRAUD_CHECKS_REPOSITORY = Symbol("FRAUD_CHECKS_REPOSITORY");

export const FRAUD_SYSTEM_CONFIG_KEYS = {
  basicDailyLimit: "limits.basic_daily_limit",
  verifiedDailyLimit: "limits.verified_daily_limit",
  minPaymentAmount: "limits.min_payment_amount",
  maxPaymentAmount: "limits.max_payment_amount",
  velocityMaxAttempts: "fraud.velocity_max_attempts",
  velocityWindowSeconds: "fraud.velocity_window_seconds",
  velocityBlockMinutes: "fraud.velocity_block_minutes",
} as const;

export const ALL_FRAUD_SYSTEM_CONFIG_KEYS = Object.values(
  FRAUD_SYSTEM_CONFIG_KEYS,
);

export interface ListFraudBlocksFilter {
  customerId?: string;
  activeOnly?: boolean;
}

export interface FraudEvaluationTxRepository {
  loadLimitsConfig(): Promise<FraudLimitsConfig>;
  findEffectiveBlock(customerId: string, now: Date): Promise<FraudBlock | null>;
  countVelocityAttemptsSince(
    customerId: string,
    windowStart: Date,
    now: Date,
  ): Promise<number>;
  recordVelocityAttempt(customerId: string, attemptedAt: Date): Promise<void>;
  createBlock(block: FraudBlock): Promise<FraudBlock>;
}

export interface PartialFraudLimitsUpdate {
  basicDailyLimit?: string;
  verifiedDailyLimit?: string;
  minPaymentAmount?: string;
  maxPaymentAmount?: string;
  velocityMaxAttempts?: number;
  velocityWindowSeconds?: number;
  velocityBlockMinutes?: number;
}

export interface UpdateFraudLimitsResult {
  previous: FraudLimitsConfig;
  updated: FraudLimitsConfig;
}

/**
 * Persistence boundary for Student 2's Fraud Checks module.
 * Owns only `fraud_blocks`, `velocity_attempts`, and `system_configs` (`limits.*`, `fraud.*`).
 */
export interface FraudChecksRepositoryPort {
  loadLimitsConfig(): Promise<FraudLimitsConfig>;
  updateLimitsAtomically(
    patch: PartialFraudLimitsUpdate,
    computeNextConfig: (current: FraudLimitsConfig) => FraudLimitsConfig,
    updatedBy?: string,
  ): Promise<UpdateFraudLimitsResult>;
  runEvaluationInCustomerLock<T>(
    customerId: string,
    callback: (txRepo: FraudEvaluationTxRepository) => Promise<T>,
  ): Promise<T>;
  findEffectiveBlock(customerId: string, now: Date): Promise<FraudBlock | null>;
  findBlockById(id: string): Promise<FraudBlock | null>;
  listBlocks(
    filter?: ListFraudBlocksFilter,
    now?: Date,
  ): Promise<FraudBlock[]>;
  createBlock(block: FraudBlock): Promise<FraudBlock>;
  deactivateBlock(id: string, now: Date): Promise<FraudBlock>;
  countVelocityAttemptsSince(
    customerId: string,
    windowStart: Date,
    now: Date,
  ): Promise<number>;
  recordVelocityAttempt(customerId: string, attemptedAt: Date): Promise<void>;
}
