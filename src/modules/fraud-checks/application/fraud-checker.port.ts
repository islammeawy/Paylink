export const FRAUD_CHECKER = Symbol("FRAUD_CHECKER");

export type AccountTier = "BASIC" | "VERIFIED";

export type FraudBlockType = "MANUAL" | "VELOCITY";

export type FraudRejectionReason =
  | "ACCOUNT_BLOCKED"
  | "VELOCITY_LIMIT_EXCEEDED"
  | "BELOW_MINIMUM_PAYMENT_AMOUNT"
  | "EXCEEDS_MAXIMUM_PAYMENT_LIMIT"
  | "DAILY_LIMIT_EXCEEDED";

export interface FraudEvaluationContext {
  customerId: string;
  userTier: AccountTier;
  billAmount: string;
  dailyUsedAmount: string;
  isIdempotentReplay?: boolean;
  now?: Date;
}

export interface FraudCheckResult {
  allowed: boolean;
  reasonCode?: FraudRejectionReason;
  message?: string;
  remainingDailyLimit?: string;
  blockedUntil?: Date;
}

export interface AccountBlockStatus {
  customerId: string;
  isBlocked: boolean;
  blockType?: FraudBlockType;
  reason?: string;
  blockedUntil?: Date;
}

/**
 * Public application port exported by FraudChecksModule
 * for consumption by PaymentProcessing (Student 3).
 * Accepts userTier and dailyUsedAmount in context to avoid circular module imports.
 */
export interface FraudChecker {
  evaluate(context: FraudEvaluationContext): Promise<FraudCheckResult>;
  isAccountBlocked(
    customerId: string,
    now?: Date,
  ): Promise<AccountBlockStatus>;
}
