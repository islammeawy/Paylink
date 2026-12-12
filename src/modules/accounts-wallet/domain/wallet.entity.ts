import { ValidationError } from "../../../shared/errors";
import { Money } from "../../../shared/money";

export enum WalletOperation {
  HOLD = "HOLD",
  CAPTURE = "CAPTURE",
  RELEASE = "RELEASE",
  TOP_UP = "TOP_UP",
  REFUND = "REFUND",
}

export interface WalletOperationResult {
  available: string;
  held: string;
}

export class Wallet {
  constructor(
    readonly id: string,
    readonly userId: string,
    readonly currency = "EGP",
  ) {
    if (currency !== "EGP") {
      throw new ValidationError("Only EGP wallets are supported", "INVALID_WALLET_CURRENCY");
    }
  }

  calculateOperation(
    operation: WalletOperation,
    amount: Money,
    available: Money,
    held = Money.zero(),
  ): WalletOperationResult {
    if (!amount.isPositive()) {
      throw new ValidationError("Wallet amount must be positive", "INVALID_WALLET_AMOUNT");
    }

    let nextAvailable = available;
    let nextHeld = held;

    switch (operation) {
      case WalletOperation.HOLD:
        if (available.lessThan(amount)) {
          throw new ValidationError(
            "Insufficient available balance",
            "INSUFFICIENT_FUNDS",
            { available: available.toFixedString(), required: amount.toFixedString() },
          );
        }
        nextAvailable = available.subtract(amount);
        nextHeld = held.add(amount);
        break;
      case WalletOperation.RELEASE:
        if (held.lessThan(amount)) {
          throw new ValidationError(
            "Insufficient held balance",
            "INSUFFICIENT_HELD_BALANCE",
            { held: held.toFixedString(), required: amount.toFixedString() },
          );
        }
        nextAvailable = available.add(amount);
        nextHeld = held.subtract(amount);
        break;
      case WalletOperation.TOP_UP:
        nextAvailable = available.add(amount);
        break;
      case WalletOperation.CAPTURE:
        if (held.lessThan(amount)) {
          throw new ValidationError(
            "Insufficient held balance",
            "INSUFFICIENT_HELD_BALANCE",
            { held: held.toFixedString(), required: amount.toFixedString() },
          );
        }
        nextHeld = held.subtract(amount);
        break;
      case WalletOperation.REFUND:
        nextAvailable = available.add(amount);
        break;
    }

    if (nextAvailable.isNegative() || nextHeld.isNegative()) {
      throw new ValidationError(
        "Wallet balances cannot become negative",
        "NEGATIVE_WALLET_BALANCE",
      );
    }

    return {
      available: nextAvailable.toFixedString(),
      held: nextHeld.toFixedString(),
    };
  }
}
