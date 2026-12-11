import { ValidationError } from "../../../shared/errors";
import { Money, MoneyInput } from "../../../shared/money";
import {
  AccountTier,
  FraudBlock,
  FraudRejectionReason,
} from "./fraud-block.entity";
import { FraudLimitsConfig } from "./fraud-rules.config";

export interface FraudEvaluationInput {
  customerId: string;
  userTier: AccountTier;
  billAmount: MoneyInput;
  dailyUsedAmount: MoneyInput;
  activeBlock?: FraudBlock | null;
  recentAttemptsInWindow: number;
  isIdempotentReplay?: boolean;
  rules: FraudLimitsConfig;
  now?: Date;
}

export interface FraudEvaluationDecision {
  allowed: boolean;
  reasonCode?: FraudRejectionReason;
  message?: string;
  remainingDailyLimit?: Money;
  blockedUntil?: Date;
  shouldTriggerVelocityBlock: boolean;
  shouldRecordVelocityAttempt: boolean;
}

/**
 * INITIAL PROCEDURAL IMPLEMENTATION ("Before" Chain of Responsibility refactoring).
 * Evaluates fraud checks using a monolithic if/else cascade in locked order:
 * 1) Blocked Account -> 2) Velocity Limit -> 3) Single Bounds -> 4) Daily Limit.
 */
export class FraudEvaluationEngine {
  evaluate(input: FraudEvaluationInput): FraudEvaluationDecision {
    const customerId = input.customerId?.trim();
    if (!customerId) {
      throw new ValidationError("customerId is required", "INVALID_FRAUD_INPUT");
    }

    const now = input.now ?? new Date();
    if (Number.isNaN(now.getTime())) {
      throw new ValidationError("Evaluation timestamp must be valid", "INVALID_TIMESTAMP");
    }

    const billAmount = Money.of(input.billAmount);
    if (billAmount.isNegative()) {
      throw new ValidationError("billAmount cannot be negative", "INVALID_MONEY_AMOUNT");
    }

    const dailyUsed = Money.of(input.dailyUsedAmount);
    if (dailyUsed.isNegative()) {
      throw new ValidationError(
        "dailyUsedAmount cannot be negative",
        "INVALID_MONEY_AMOUNT",
      );
    }

    if (
      !Number.isInteger(input.recentAttemptsInWindow) ||
      input.recentAttemptsInWindow < 0
    ) {
      throw new ValidationError(
        "recentAttemptsInWindow must be a non-negative integer",
        "INVALID_FRAUD_INPUT",
      );
    }

    const isReplay = Boolean(input.isIdempotentReplay);

    // 1. Blocked User/Account check
    if (input.activeBlock && input.activeBlock.isEffectiveAt(now)) {
      return {
        allowed: false,
        reasonCode: "ACCOUNT_BLOCKED",
        message: input.activeBlock.reason,
        blockedUntil: input.activeBlock.blockedUntil ?? undefined,
        shouldTriggerVelocityBlock: false,
        shouldRecordVelocityAttempt: false,
      };
    }

    // 2. Velocity check (skip for idempotent replays)
    if (!isReplay && input.recentAttemptsInWindow >= input.rules.velocityMaxAttempts) {
      const blockedUntil = new Date(
        now.getTime() + input.rules.velocityBlockMinutes * 60_000,
      );
      return {
        allowed: false,
        reasonCode: "VELOCITY_LIMIT_EXCEEDED",
        message: `More than ${input.rules.velocityMaxAttempts} payment attempts within ${input.rules.velocityWindowSeconds} seconds`,
        blockedUntil,
        shouldTriggerVelocityBlock: true,
        shouldRecordVelocityAttempt: true,
      };
    }

    // 3. Single-transaction min/max bounds check
    if (billAmount.lessThan(input.rules.minPaymentAmount)) {
      return {
        allowed: false,
        reasonCode: "BELOW_MINIMUM_PAYMENT_AMOUNT",
        message: `Payment amount ${billAmount.toFixedString()} EGP is below minimum ${input.rules.minPaymentAmount.toFixedString()} EGP`,
        shouldTriggerVelocityBlock: false,
        shouldRecordVelocityAttempt: !isReplay,
      };
    } else if (billAmount.greaterThan(input.rules.maxPaymentAmount)) {
      return {
        allowed: false,
        reasonCode: "EXCEEDS_MAXIMUM_PAYMENT_LIMIT",
        message: `Payment amount ${billAmount.toFixedString()} EGP exceeds maximum ${input.rules.maxPaymentAmount.toFixedString()} EGP`,
        shouldTriggerVelocityBlock: false,
        shouldRecordVelocityAttempt: !isReplay,
      };
    }

    // 4. Daily cumulative UTC limit check
    const dailyLimit = input.rules.getDailyLimitForTier(input.userTier);
    const projectedDailyTotal = dailyUsed.add(billAmount);

    if (projectedDailyTotal.greaterThan(dailyLimit)) {
      const remainingBeforeBill = dailyLimit.subtract(dailyUsed);
      return {
        allowed: false,
        reasonCode: "DAILY_LIMIT_EXCEEDED",
        message: `${input.userTier} daily limit of ${dailyLimit.toFixedString()} EGP exceeded`,
        remainingDailyLimit: remainingBeforeBill.isNegative()
          ? Money.zero()
          : remainingBeforeBill,
        shouldTriggerVelocityBlock: false,
        shouldRecordVelocityAttempt: !isReplay,
      };
    }

    return {
      allowed: true,
      remainingDailyLimit: dailyLimit.subtract(projectedDailyTotal),
      shouldTriggerVelocityBlock: false,
      shouldRecordVelocityAttempt: !isReplay,
    };
  }
}
