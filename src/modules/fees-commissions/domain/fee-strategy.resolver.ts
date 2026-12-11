import { ValidationError } from "../../../shared/errors";
import type { FeeStrategyType } from "./fee-configuration.entity";
import type { FeeStrategy } from "./fee-strategy.interface";
import { FixedFeeStrategy } from "./fixed-fee.strategy";
import { PercentageWithMinFeeStrategy } from "./percentage-with-min-fee.strategy";
import { TieredFeeStrategy } from "./tiered-fee.strategy";

export class FeeStrategyResolver {
  private readonly strategies: ReadonlyMap<FeeStrategyType, FeeStrategy>;

  constructor(
    strategies: readonly FeeStrategy[] = [
      new FixedFeeStrategy(),
      new PercentageWithMinFeeStrategy(),
      new TieredFeeStrategy(),
    ],
  ) {
    this.strategies = new Map(
      strategies.map((strategy) => [strategy.type, strategy]),
    );
  }

  resolve(strategyType: FeeStrategyType): FeeStrategy {
    const strategy = this.strategies.get(strategyType);
    if (!strategy) {
      throw new ValidationError(
        `No fee strategy registered for type "${String(strategyType)}"`,
        "UNSUPPORTED_FEE_STRATEGY",
      );
    }
    return strategy;
  }
}
