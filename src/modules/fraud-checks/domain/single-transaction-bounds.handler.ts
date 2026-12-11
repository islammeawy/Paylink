import {
  BaseFraudCheckHandler,
  FraudChainContext,
  FraudEvaluationDecision,
} from "./fraud-check-handler";

/**
 * Handler 3 in the chain: enforces configured global min/max per-payment bounds.
 */
export class SingleTransactionBoundsHandler extends BaseFraudCheckHandler {
  handle(context: FraudChainContext): FraudEvaluationDecision {
    if (context.billAmount.lessThan(context.rules.minPaymentAmount)) {
      return {
        allowed: false,
        reasonCode: "BELOW_MINIMUM_PAYMENT_AMOUNT",
        message: `Payment amount ${context.billAmount.toFixedString()} EGP is below minimum ${context.rules.minPaymentAmount.toFixedString()} EGP`,
        shouldTriggerVelocityBlock: false,
        shouldRecordVelocityAttempt: !context.isIdempotentReplay,
      };
    }

    if (context.billAmount.greaterThan(context.rules.maxPaymentAmount)) {
      return {
        allowed: false,
        reasonCode: "EXCEEDS_MAXIMUM_PAYMENT_LIMIT",
        message: `Payment amount ${context.billAmount.toFixedString()} EGP exceeds maximum ${context.rules.maxPaymentAmount.toFixedString()} EGP`,
        shouldTriggerVelocityBlock: false,
        shouldRecordVelocityAttempt: !context.isIdempotentReplay,
      };
    }

    return this.passToNext(context);
  }
}
