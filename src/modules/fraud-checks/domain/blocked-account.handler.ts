import {
  BaseFraudCheckHandler,
  FraudChainContext,
  FraudEvaluationDecision,
} from "./fraud-check-handler";

/**
 * Handler 1 in the chain: rejects already-blocked customer accounts immediately
 * (both manual support/admin blocks and active unexpired velocity blocks).
 */
export class BlockedAccountHandler extends BaseFraudCheckHandler {
  handle(context: FraudChainContext): FraudEvaluationDecision {
    if (context.activeBlock && context.activeBlock.isEffectiveAt(context.now)) {
      return {
        allowed: false,
        reasonCode: "ACCOUNT_BLOCKED",
        message: context.activeBlock.reason,
        blockedUntil: context.activeBlock.blockedUntil ?? undefined,
        shouldTriggerVelocityBlock: false,
        shouldRecordVelocityAttempt: false,
      };
    }

    return this.passToNext(context);
  }
}
