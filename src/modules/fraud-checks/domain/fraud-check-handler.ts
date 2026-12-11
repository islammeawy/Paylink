import { Money } from "../../../shared/money";
import {
  AccountTier,
  FraudBlock,
  FraudRejectionReason,
} from "./fraud-block.entity";
import { FraudLimitsConfig } from "./fraud-rules.config";

export interface FraudChainContext {
  customerId: string;
  userTier: AccountTier;
  billAmount: Money;
  dailyUsedAmount: Money;
  activeBlock?: FraudBlock | null;
  recentAttemptsInWindow: number;
  isIdempotentReplay: boolean;
  rules: FraudLimitsConfig;
  now: Date;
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
 * Handler interface for the Fraud Check Chain of Responsibility.
 */
export interface FraudCheckHandler {
  setNext(handler: FraudCheckHandler): FraudCheckHandler;
  handle(context: FraudChainContext): FraudEvaluationDecision;
}

/**
 * Base handler encapsulating sequential linking (`setNext`) and default pass-through.
 */
export abstract class BaseFraudCheckHandler implements FraudCheckHandler {
  private nextHandler: FraudCheckHandler | null = null;

  setNext(handler: FraudCheckHandler): FraudCheckHandler {
    this.nextHandler = handler;
    return handler;
  }

  abstract handle(context: FraudChainContext): FraudEvaluationDecision;

  protected passToNext(
    context: FraudChainContext,
    terminalDecision?: () => FraudEvaluationDecision,
  ): FraudEvaluationDecision {
    if (this.nextHandler) {
      return this.nextHandler.handle(context);
    }

    if (terminalDecision) {
      return terminalDecision();
    }

    return {
      allowed: true,
      shouldTriggerVelocityBlock: false,
      shouldRecordVelocityAttempt: !context.isIdempotentReplay,
    };
  }
}
