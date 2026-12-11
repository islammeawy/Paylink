import {
  BaseFraudCheckHandler,
  FraudChainContext,
  FraudEvaluationDecision,
} from "./fraud-check-handler";

/**
 * Handler 2 in the chain: enforces rolling-window payment velocity limits.
 * Skips counting/blocking for idempotent payment retries.
 */
export class VelocityCheckHandler extends BaseFraudCheckHandler {
  handle(context: FraudChainContext): FraudEvaluationDecision {
    if (
      !context.isIdempotentReplay &&
      context.recentAttemptsInWindow >= context.rules.velocityMaxAttempts
    ) {
      const blockedUntil = new Date(
        context.now.getTime() + context.rules.velocityBlockMinutes * 60_000,
      );

      return {
        allowed: false,
        reasonCode: "VELOCITY_LIMIT_EXCEEDED",
        message: `More than ${context.rules.velocityMaxAttempts} payment attempts within ${context.rules.velocityWindowSeconds} seconds`,
        blockedUntil,
        shouldTriggerVelocityBlock: true,
        shouldRecordVelocityAttempt: true,
      };
    }

    return this.passToNext(context);
  }
}
