import { ValidationError } from "../../../shared/errors";
import { Money, MoneyInput } from "../../../shared/money";
import { AccountTier, FraudBlock } from "./fraud-block.entity";
import { FraudCheckChainBuilder } from "./fraud-check-chain.builder";
import {
  FraudChainContext,
  FraudCheckHandler,
  FraudEvaluationDecision,
} from "./fraud-check-handler";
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

export type { FraudEvaluationDecision };

/**
 * REFACTORED IMPLEMENTATION ("After" Chain of Responsibility refactoring).
 * Validates inputs into a typed FraudChainContext and delegates evaluation
 * through the assembled FraudCheckHandler chain.
 */
export class FraudEvaluationEngine {
  private readonly headHandler: FraudCheckHandler;

  constructor(headHandler: FraudCheckHandler = FraudCheckChainBuilder.buildDefaultChain()) {
    this.headHandler = headHandler;
  }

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

    const dailyUsedAmount = Money.of(input.dailyUsedAmount);
    if (dailyUsedAmount.isNegative()) {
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

    const context: FraudChainContext = {
      customerId,
      userTier: input.userTier,
      billAmount,
      dailyUsedAmount,
      activeBlock: input.activeBlock,
      recentAttemptsInWindow: input.recentAttemptsInWindow,
      isIdempotentReplay: Boolean(input.isIdempotentReplay),
      rules: input.rules,
      now,
    };

    return this.headHandler.handle(context);
  }
}
