import { Money } from "../../../shared/money";
import type {
  FeeConfiguration,
  FeeStrategyType,
} from "./fee-configuration.entity";

export interface FeeStrategy {
  readonly type: FeeStrategyType;
  calculate(billAmount: Money, config: FeeConfiguration): Money;
}
