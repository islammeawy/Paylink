import { ValidationError } from "../../../shared/errors";
import { BlockedAccountHandler } from "./blocked-account.handler";
import { DailyLimitHandler } from "./daily-limit.handler";
import { FraudCheckHandler } from "./fraud-check-handler";
import { SingleTransactionBoundsHandler } from "./single-transaction-bounds.handler";
import { VelocityCheckHandler } from "./velocity-check.handler";

/**
 * Assembles the canonical PayLink Fraud Check Chain of Responsibility:
 * BlockedAccount -> VelocityCheck -> SingleTransactionBounds -> DailyLimit.
 */
export class FraudCheckChainBuilder {
  static buildDefaultChain(): FraudCheckHandler {
    return FraudCheckChainBuilder.buildCustomChain([
      new BlockedAccountHandler(),
      new VelocityCheckHandler(),
      new SingleTransactionBoundsHandler(),
      new DailyLimitHandler(),
    ]);
  }

  static buildCustomChain(handlers: FraudCheckHandler[]): FraudCheckHandler {
    if (handlers.length === 0) {
      throw new ValidationError(
        "Fraud check chain requires at least one handler",
        "EMPTY_FRAUD_CHAIN",
      );
    }

    for (let i = 0; i < handlers.length - 1; i += 1) {
      handlers[i].setNext(handlers[i + 1]);
    }

    return handlers[0];
  }
}
