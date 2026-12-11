import { ValidationError } from "../../../shared/errors";
import { Money } from "../../../shared/money";
import type { FeeConfiguration } from "./fee-configuration.entity";
import type { FeeStrategy } from "./fee-strategy.interface";

export class TieredFeeStrategy implements FeeStrategy {
  readonly type = "TIERED" as const;

  calculate(billAmount: Money, config: FeeConfiguration): Money {
    if (
      !config.tierThreshold ||
      !config.feeUpToThreshold ||
      !config.feeAboveThreshold
    ) {
      throw new ValidationError(
        "tierThreshold, feeUpToThreshold, and feeAboveThreshold are required for TieredFeeStrategy",
        "INVALID_FEE_CONFIG",
      );
    }

    return billAmount.lessThanOrEqual(config.tierThreshold)
      ? config.feeUpToThreshold.round(2)
      : config.feeAboveThreshold.round(2);
  }
}
