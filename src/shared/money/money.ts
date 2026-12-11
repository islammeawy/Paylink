import Decimal from "decimal.js";
import { ValidationError } from "../errors/domain-error";

const MoneyDecimal = Decimal.clone({
  precision: 20,
  rounding: Decimal.ROUND_HALF_UP,
});

type DecimalValue = InstanceType<typeof MoneyDecimal>;

export type MoneyInput = Money | string | number | Decimal;

/**
 * Immutable exact-decimal monetary value object for EGP calculations.
 * Uses decimal.js with ROUND_HALF_UP to eliminate binary floating-point drift.
 */
export class Money {
  private readonly value: DecimalValue;

  private constructor(value: DecimalValue) {
    this.value = value;
  }

  static of(input: MoneyInput): Money {
    if (input instanceof Money) {
      return input;
    }

    if (typeof input === "string") {
      const trimmed = input.trim();
      if (trimmed.length === 0) {
        throw new ValidationError("Monetary amount cannot be empty", "INVALID_MONEY_AMOUNT");
      }
      try {
        const parsed = new MoneyDecimal(trimmed);
        if (!parsed.isFinite()) {
          throw new ValidationError("Monetary amount must be finite", "INVALID_MONEY_AMOUNT");
        }
        return new Money(parsed);
      } catch (error) {
        if (error instanceof ValidationError) {
          throw error;
        }
        throw new ValidationError(
          `Invalid monetary amount: "${input}"`,
          "INVALID_MONEY_AMOUNT",
        );
      }
    }

    if (typeof input === "number") {
      if (!Number.isFinite(input)) {
        throw new ValidationError("Monetary amount must be finite", "INVALID_MONEY_AMOUNT");
      }
      return new Money(new MoneyDecimal(input));
    }

    if (Decimal.isDecimal(input)) {
      if (!input.isFinite()) {
        throw new ValidationError("Monetary amount must be finite", "INVALID_MONEY_AMOUNT");
      }
      return new Money(new MoneyDecimal(input));
    }

    throw new ValidationError("Unsupported monetary input type", "INVALID_MONEY_AMOUNT");
  }

  static zero(): Money {
    return new Money(new MoneyDecimal(0));
  }

  static min(a: Money, b: Money): Money {
    return a.lessThanOrEqual(b) ? a : b;
  }

  static max(a: Money, b: Money): Money {
    return a.greaterThanOrEqual(b) ? a : b;
  }

  add(other: MoneyInput): Money {
    return new Money(this.value.plus(Money.of(other).value));
  }

  subtract(other: MoneyInput): Money {
    return new Money(this.value.minus(Money.of(other).value));
  }

  multiply(factor: string | number | Decimal, decimals = 2): Money {
    const parsedFactor = Money.parseFactor(factor);
    const rounded = this.value
      .times(parsedFactor)
      .toDecimalPlaces(decimals, MoneyDecimal.ROUND_HALF_UP);
    return new Money(rounded);
  }

  percentage(ratePercent: string | number | Decimal, decimals = 2): Money {
    const parsedRate = Money.parseFactor(ratePercent);
    const rounded = this.value
      .times(parsedRate)
      .dividedBy(100)
      .toDecimalPlaces(decimals, MoneyDecimal.ROUND_HALF_UP);
    return new Money(rounded);
  }

  round(decimals = 2): Money {
    return new Money(
      this.value.toDecimalPlaces(decimals, MoneyDecimal.ROUND_HALF_UP),
    );
  }

  equals(other: MoneyInput): boolean {
    return this.value.equals(Money.of(other).value);
  }

  compareTo(other: MoneyInput): number {
    return this.value.comparedTo(Money.of(other).value);
  }

  greaterThan(other: MoneyInput): boolean {
    return this.value.greaterThan(Money.of(other).value);
  }

  greaterThanOrEqual(other: MoneyInput): boolean {
    return this.value.greaterThanOrEqualTo(Money.of(other).value);
  }

  lessThan(other: MoneyInput): boolean {
    return this.value.lessThan(Money.of(other).value);
  }

  lessThanOrEqual(other: MoneyInput): boolean {
    return this.value.lessThanOrEqualTo(Money.of(other).value);
  }

  isZero(): boolean {
    return this.value.isZero();
  }

  isNegative(): boolean {
    return this.value.isNegative() && !this.value.isZero();
  }

  isPositive(): boolean {
    return this.value.isPositive() && !this.value.isZero();
  }

  toFixedString(decimals = 2): string {
    return this.value.toFixed(decimals, MoneyDecimal.ROUND_HALF_UP);
  }

  toString(): string {
    return this.toFixedString(2);
  }

  toDecimal(): DecimalValue {
    return new MoneyDecimal(this.value);
  }

  private static parseFactor(factor: string | number | Decimal): DecimalValue {
    if (typeof factor === "number") {
      if (!Number.isFinite(factor)) {
        throw new ValidationError("Factor must be finite", "INVALID_FACTOR");
      }
      return new MoneyDecimal(factor);
    }

    if (typeof factor === "string") {
      const trimmed = factor.trim();
      if (trimmed.length === 0) {
        throw new ValidationError("Factor cannot be empty", "INVALID_FACTOR");
      }
      try {
        const parsed = new MoneyDecimal(trimmed);
        if (!parsed.isFinite()) {
          throw new ValidationError("Factor must be finite", "INVALID_FACTOR");
        }
        return parsed;
      } catch (error) {
        if (error instanceof ValidationError) {
          throw error;
        }
        throw new ValidationError(`Invalid factor: "${factor}"`, "INVALID_FACTOR");
      }
    }

    if (Decimal.isDecimal(factor)) {
      if (!factor.isFinite()) {
        throw new ValidationError("Factor must be finite", "INVALID_FACTOR");
      }
      return new MoneyDecimal(factor);
    }

    throw new ValidationError("Unsupported factor input type", "INVALID_FACTOR");
  }
}
