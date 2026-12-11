import { ValidationError } from "../../../shared/errors";
import { Money, type MoneyInput } from "../../../shared/money";
import {
  CommissionCalculator,
  type CommissionDomainResult,
} from "./commission.calculator";
import type {
  FeeConfiguration,
  FeeStrategyType,
} from "./fee-configuration.entity";
import { FeeStrategyResolver } from "./fee-strategy.resolver";
import type { Promotion } from "./promotion.entity";
import { PromotionPolicy } from "./promotion.policy";

export interface CalculateFeeDomainInput {
  billerId: string;
  billAmount: MoneyInput;
  config: FeeConfiguration;
  promotion?: Promotion | null;
  at?: Date;
}

export interface FeeDomainResult {
  billAmount: Money;
  feeAmount: Money;
  totalAmount: Money;
  strategyType: FeeStrategyType;
  promotionApplied: boolean;
  promotionId?: string;
}

export type { CommissionDomainResult };

/**
 * Refactored FeeCalculationEngine ("After" Strategy Pattern).
 * Composes PromotionPolicy, FeeStrategyResolver, and CommissionCalculator
 * without procedural conditional branching on strategy types.
 */
export class FeeCalculationEngine {
  constructor(
    private readonly strategyResolver: FeeStrategyResolver = new FeeStrategyResolver(),
    private readonly promotionPolicy: PromotionPolicy = new PromotionPolicy(),
    private readonly commissionCalculator: CommissionCalculator = new CommissionCalculator(),
  ) {}

  calculateFee(input: CalculateFeeDomainInput): FeeDomainResult {
    const billAmount = Money.of(input.billAmount);
    if (!billAmount.isPositive()) {
      throw new ValidationError(
        "Bill amount must be greater than 0.00 EGP",
        "INVALID_BILL_AMOUNT",
      );
    }

    const promoResult = this.promotionPolicy.evaluate(
      input.billerId,
      input.promotion,
      input.at ?? new Date(),
    );

    if (promoResult.applied) {
      const zeroFee = Money.zero();
      return {
        billAmount,
        feeAmount: zeroFee,
        totalAmount: billAmount.add(zeroFee),
        strategyType: input.config.strategyType,
        promotionApplied: true,
        promotionId: promoResult.promotionId,
      };
    }

    const strategy = this.strategyResolver.resolve(input.config.strategyType);
    const feeAmount = strategy.calculate(billAmount, input.config);

    return {
      billAmount,
      feeAmount,
      totalAmount: billAmount.add(feeAmount),
      strategyType: input.config.strategyType,
      promotionApplied: false,
    };
  }

  calculateCommission(
    feeInput: MoneyInput,
    commissionRatePercent?: string,
  ): CommissionDomainResult {
    return this.commissionCalculator.calculate(feeInput, commissionRatePercent);
  }
}
