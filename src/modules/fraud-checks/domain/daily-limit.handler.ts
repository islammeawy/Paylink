import { Money } from "../../../shared/money";
import {
  BaseFraudCheckHandler,
  FraudChainContext,
  FraudEvaluationDecision,
} from "./fraud-check-handler";

/**
 * Handler 4 in the chain: enforces UTC-day cumulative spend caps per account tier
 * (BASIC = 5,000 EGP, VERIFIED = 30,000 EGP by default).
 */
export class DailyLimitHandler extends BaseFraudCheckHandler {
  handle(context: FraudChainContext): FraudEvaluationDecision {
    const dailyLimit = context.rules.getDailyLimitForTier(context.userTier);
    const projectedDailyTotal = context.dailyUsedAmount.add(context.billAmount);

    if (projectedDailyTotal.greaterThan(dailyLimit)) {
      const remainingBeforeBill = dailyLimit.subtract(context.dailyUsedAmount);
      return {
        allowed: false,
        reasonCode: "DAILY_LIMIT_EXCEEDED",
        message: `${context.userTier} daily limit of ${dailyLimit.toFixedString()} EGP exceeded`,
        remainingDailyLimit: remainingBeforeBill.isNegative()
          ? Money.zero()
          : remainingBeforeBill,
        shouldTriggerVelocityBlock: false,
        shouldRecordVelocityAttempt: !context.isIdempotentReplay,
      };
    }

    return this.passToNext(context, () => ({
      allowed: true,
      remainingDailyLimit: dailyLimit.subtract(projectedDailyTotal),
      shouldTriggerVelocityBlock: false,
      shouldRecordVelocityAttempt: !context.isIdempotentReplay,
    }));
  }
}
