import { ValidationError } from "../../../shared/errors";
import { Money, MoneyInput } from "../../../shared/money";
import { AccountTier } from "./fraud-block.entity";

export const DEFAULT_FRAUD_RULE_VALUES = {
  basicDailyLimit: "5000.00",
  verifiedDailyLimit: "30000.00",
  minPaymentAmount: "5.00",
  maxPaymentAmount: "10000.00",
  velocityMaxAttempts: 5,
  velocityWindowSeconds: 60,
  velocityBlockMinutes: 10,
} as const;

export interface FraudLimitsConfigInput {
  basicDailyLimit: MoneyInput;
  verifiedDailyLimit: MoneyInput;
  minPaymentAmount: MoneyInput;
  maxPaymentAmount: MoneyInput;
  velocityMaxAttempts: number;
  velocityWindowSeconds: number;
  velocityBlockMinutes: number;
}

/**
 * Validated runtime fraud rules value object.
 * Monetary bounds use exact decimal.js arithmetic with ROUND_HALF_UP.
 */
export class FraudLimitsConfig {
  public readonly basicDailyLimit: Money;
  public readonly verifiedDailyLimit: Money;
  public readonly minPaymentAmount: Money;
  public readonly maxPaymentAmount: Money;
  public readonly velocityMaxAttempts: number;
  public readonly velocityWindowSeconds: number;
  public readonly velocityBlockMinutes: number;

  private constructor(props: {
    basicDailyLimit: Money;
    verifiedDailyLimit: Money;
    minPaymentAmount: Money;
    maxPaymentAmount: Money;
    velocityMaxAttempts: number;
    velocityWindowSeconds: number;
    velocityBlockMinutes: number;
  }) {
    this.basicDailyLimit = props.basicDailyLimit;
    this.verifiedDailyLimit = props.verifiedDailyLimit;
    this.minPaymentAmount = props.minPaymentAmount;
    this.maxPaymentAmount = props.maxPaymentAmount;
    this.velocityMaxAttempts = props.velocityMaxAttempts;
    this.velocityWindowSeconds = props.velocityWindowSeconds;
    this.velocityBlockMinutes = props.velocityBlockMinutes;
  }

  static create(input: FraudLimitsConfigInput): FraudLimitsConfig {
    const basicDailyLimit = Money.of(input.basicDailyLimit);
    const verifiedDailyLimit = Money.of(input.verifiedDailyLimit);
    const minPaymentAmount = Money.of(input.minPaymentAmount);
    const maxPaymentAmount = Money.of(input.maxPaymentAmount);

    if (
      !basicDailyLimit.isPositive() ||
      !verifiedDailyLimit.isPositive() ||
      !minPaymentAmount.isPositive() ||
      !maxPaymentAmount.isPositive()
    ) {
      throw new ValidationError(
        "All monetary fraud limits must be strictly positive",
        "INVALID_FRAUD_LIMITS",
      );
    }

    if (minPaymentAmount.greaterThan(maxPaymentAmount)) {
      throw new ValidationError(
        "minPaymentAmount cannot exceed maxPaymentAmount",
        "INVALID_FRAUD_LIMITS",
      );
    }

    if (
      !Number.isInteger(input.velocityMaxAttempts) ||
      input.velocityMaxAttempts < 1 ||
      !Number.isInteger(input.velocityWindowSeconds) ||
      input.velocityWindowSeconds < 1 ||
      !Number.isInteger(input.velocityBlockMinutes) ||
      input.velocityBlockMinutes < 1
    ) {
      throw new ValidationError(
        "Velocity parameters must be positive integers (>= 1)",
        "INVALID_FRAUD_LIMITS",
      );
    }

    return new FraudLimitsConfig({
      basicDailyLimit,
      verifiedDailyLimit,
      minPaymentAmount,
      maxPaymentAmount,
      velocityMaxAttempts: input.velocityMaxAttempts,
      velocityWindowSeconds: input.velocityWindowSeconds,
      velocityBlockMinutes: input.velocityBlockMinutes,
    });
  }

  static createDefaults(): FraudLimitsConfig {
    return FraudLimitsConfig.create({
      basicDailyLimit: DEFAULT_FRAUD_RULE_VALUES.basicDailyLimit,
      verifiedDailyLimit: DEFAULT_FRAUD_RULE_VALUES.verifiedDailyLimit,
      minPaymentAmount: DEFAULT_FRAUD_RULE_VALUES.minPaymentAmount,
      maxPaymentAmount: DEFAULT_FRAUD_RULE_VALUES.maxPaymentAmount,
      velocityMaxAttempts: DEFAULT_FRAUD_RULE_VALUES.velocityMaxAttempts,
      velocityWindowSeconds: DEFAULT_FRAUD_RULE_VALUES.velocityWindowSeconds,
      velocityBlockMinutes: DEFAULT_FRAUD_RULE_VALUES.velocityBlockMinutes,
    });
  }

  getDailyLimitForTier(tier: AccountTier): Money {
    return tier === "VERIFIED" ? this.verifiedDailyLimit : this.basicDailyLimit;
  }
}

export function getUtcDayWindow(now: Date): { dayStartUtc: Date; dayEndUtc: Date } {
  if (Number.isNaN(now.getTime())) {
    throw new ValidationError("Timestamp must be valid", "INVALID_TIMESTAMP");
  }

  const dayStartUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
  );
  const dayEndUtc = new Date(dayStartUtc.getTime() + 86_400_000);
  return { dayStartUtc, dayEndUtc };
}

export function getRollingWindowStart(now: Date, windowSeconds: number): Date {
  if (Number.isNaN(now.getTime())) {
    throw new ValidationError("Timestamp must be valid", "INVALID_TIMESTAMP");
  }
  if (!Number.isInteger(windowSeconds) || windowSeconds < 1) {
    throw new ValidationError(
      "Rolling window duration must be a positive integer in seconds",
      "INVALID_FRAUD_LIMITS",
    );
  }
  return new Date(now.getTime() - windowSeconds * 1000);
}
