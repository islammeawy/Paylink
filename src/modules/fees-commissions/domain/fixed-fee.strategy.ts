import { ValidationError } from "../../../shared/errors";
import { Money } from "../../../shared/money";
import type { FeeConfiguration } from "./fee-configuration.entity";
import type { FeeStrategy } from "./fee-strategy.interface";

export class FixedFeeStrategy implements FeeStrategy {
  readonly type = "FIXED" as const;

  calculate(_billAmount: Money, config: FeeConfiguration): Money {
    if (!config.fixedFee) {
      throw new ValidationError(
        "fixedFee is required for FixedFeeStrategy",
        "INVALID_FEE_CONFIG",
      );
    }

    return config.fixedFee.round(2);
  }
}
