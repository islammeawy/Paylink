import { ValidationError } from "../../../shared/errors";
import { Money } from "../../../shared/money";
import type { FeeConfiguration } from "./fee-configuration.entity";
import type { FeeStrategy } from "./fee-strategy.interface";

export class PercentageWithMinFeeStrategy implements FeeStrategy {
  readonly type = "PERCENTAGE_MIN" as const;

  calculate(billAmount: Money, config: FeeConfiguration): Money {
    if (!config.percentageRate || !config.minFee) {
      throw new ValidationError(
        "percentageRate and minFee are required for PercentageWithMinFeeStrategy",
        "INVALID_FEE_CONFIG",
      );
    }

    // Apply ROUND_HALF_UP to 2 decimals before clamping to the minimum floor (Ambiguity 11).
    const roundedPercentageFee = billAmount.percentage(
      config.percentageRate.toDecimal(),
      2,
    );
    return Money.max(roundedPercentageFee, config.minFee.round(2));
  }
}
