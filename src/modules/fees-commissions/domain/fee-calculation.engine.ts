import { ValidationError } from "../../../shared/errors";
import { Money, type MoneyInput } from "../../../shared/money";
import type {
  FeeConfiguration,
  FeeStrategyType,
} from "./fee-configuration.entity";
import type { Promotion } from "./promotion.entity";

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

export interface CommissionDomainResult {
  feeAmount: Money;
  commissionRate: string;
  commissionAmount: Money;
}

/**
 * Initial procedural fee calculator ("Before" snapshot prior to Strategy refactoring).
 * Uses inline conditional branching on strategyType, promotion window, and commission rate.
 */
export class FeeCalculationEngine {
  calculateFee(input: CalculateFeeDomainInput): FeeDomainResult {
    const billAmount = Money.of(input.billAmount);
    if (!billAmount.isPositive()) {
      throw new ValidationError(
        "Bill amount must be greater than 0.00 EGP",
        "INVALID_BILL_AMOUNT",
      );
    }

    const evaluatedAt = input.at ?? new Date();
    const promo = input.promotion;

    if (
      promo &&
      promo.isActive &&
      promo.billerId === input.billerId &&
      evaluatedAt.getTime() >= promo.startDate.getTime() &&
      evaluatedAt.getTime() <= promo.endDate.getTime()
    ) {
      const zeroFee = Money.zero();
      return {
        billAmount,
        feeAmount: zeroFee,
        totalAmount: billAmount.add(zeroFee),
        strategyType: input.config.strategyType,
        promotionApplied: true,
        promotionId: promo.id,
      };
    }

    let feeAmount: Money;
    if (input.config.strategyType === "FIXED") {
      if (!input.config.fixedFee) {
        throw new ValidationError(
          "Missing fixedFee for FIXED strategy",
          "INVALID_FEE_CONFIG",
        );
      }
      feeAmount = input.config.fixedFee.round(2);
    } else if (input.config.strategyType === "PERCENTAGE_MIN") {
      if (!input.config.percentageRate || !input.config.minFee) {
        throw new ValidationError(
          "Missing percentageRate or minFee for PERCENTAGE_MIN strategy",
          "INVALID_FEE_CONFIG",
        );
      }
      const computedPercentage = billAmount.percentage(
        input.config.percentageRate.toDecimal(),
        2,
      );
      feeAmount = Money.max(computedPercentage, input.config.minFee.round(2));
    } else if (input.config.strategyType === "TIERED") {
      if (
        !input.config.tierThreshold ||
        !input.config.feeUpToThreshold ||
        !input.config.feeAboveThreshold
      ) {
        throw new ValidationError(
          "Missing tiered fee thresholds for TIERED strategy",
          "INVALID_FEE_CONFIG",
        );
      }
      feeAmount = billAmount.lessThanOrEqual(input.config.tierThreshold)
        ? input.config.feeUpToThreshold.round(2)
        : input.config.feeAboveThreshold.round(2);
    } else {
      throw new ValidationError(
        `Unsupported fee strategy type: ${String(input.config.strategyType)}`,
        "UNSUPPORTED_FEE_STRATEGY",
      );
    }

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
    commissionRatePercent = "40",
  ): CommissionDomainResult {
    const feeAmount = Money.of(feeInput);
    if (feeAmount.isNegative()) {
      throw new ValidationError(
        "Service fee cannot be negative when calculating commission",
        "INVALID_FEE_AMOUNT",
      );
    }

    const rate = Money.of(commissionRatePercent);
    if (rate.isNegative()) {
      throw new ValidationError(
        "Commission rate cannot be negative",
        "INVALID_COMMISSION_RATE",
      );
    }

    const commissionAmount = feeAmount.isZero()
      ? Money.zero()
      : feeAmount.percentage(rate.toDecimal(), 2);

    return {
      feeAmount,
      commissionRate: String(commissionRatePercent).trim(),
      commissionAmount,
    };
  }
}
