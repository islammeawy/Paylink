import Decimal from "decimal.js";
import { Money } from "../../../src/shared/money";
import { ValidationError } from "../../../src/shared/errors";

describe("Money exact decimal value object", () => {
  it("avoids floating-point drift on 0.1 + 0.2", () => {
    const sum = Money.of("0.1").add(Money.of("0.2"));

    expect(sum.toFixedString()).toBe("0.30");
    expect(sum.toString()).toBe("0.30");
    expect(sum.equals(Money.of("0.30"))).toBe(true);
    expect(Money.of(0.1).add(Money.of(0.2)).toFixedString()).toBe("0.30");
  });

  it("constructs idempotently from Money and Decimal instances", () => {
    const original = Money.of("125.50");
    expect(Money.of(original)).toBe(original);

    const fromDecimal = Money.of(new Decimal("125.505"));
    expect(fromDecimal.round(2).toFixedString()).toBe("125.51");
    expect(fromDecimal.toDecimal().toString()).toBe("125.505");
  });

  it("applies ROUND_HALF_UP to 2 decimals for percentage calculations", () => {
    // 1.5% of 101.00 = 1.515 -> 1.52 (HALF_UP)
    const fee = Money.of("101.00").percentage("1.5");
    expect(fee.toFixedString()).toBe("1.52");

    // 40% of 1.52 = 0.608 -> 0.61 (HALF_UP)
    const commission = fee.percentage("40");
    expect(commission.toFixedString()).toBe("0.61");

    // Decimal factor input
    expect(Money.of("100.00").percentage(new Decimal("1.5")).toFixedString()).toBe("1.50");
    expect(Money.of("100.00").multiply(0.015).toFixedString()).toBe("1.50");
  });

  it("supports mobile minimum boundary math and fixed fee additions cleanly", () => {
    const bill = Money.of("350.00");
    const fixedFee = Money.of("2.50");
    expect(bill.add(fixedFee).toFixedString()).toBe("352.50");

    const topUpFee = Money.of("50.00").percentage("1.5");
    expect(topUpFee.toFixedString()).toBe("0.75");
    expect(Money.max(topUpFee, Money.of("1.00")).toFixedString()).toBe("1.00");
  });

  it("supports subtract, multiply, comparisons, min/max, and sign predicates", () => {
    const balance = Money.of("500.00");
    const held = balance.subtract("352.50");
    expect(held.toFixedString()).toBe("147.50");

    expect(Money.of("2.50").multiply("0.40").toFixedString()).toBe("1.00");
    expect(Money.zero().isZero()).toBe(true);
    expect(Money.of("-0.01").isNegative()).toBe(true);
    expect(Money.of("0.00").isNegative()).toBe(false);
    expect(Money.of("10.00").isPositive()).toBe(true);

    expect(Money.of("10.00").compareTo("5.00")).toBe(1);
    expect(Money.of("5.00").compareTo("5.00")).toBe(0);
    expect(Money.of("4.00").compareTo("5.00")).toBe(-1);
    expect(Money.of("10.00").greaterThan("5.00")).toBe(true);
    expect(Money.of("5.00").greaterThanOrEqual("5.00")).toBe(true);
    expect(Money.of("4.99").lessThan("5.00")).toBe(true);
    expect(Money.of("5.00").lessThanOrEqual("5.00")).toBe(true);
    expect(Money.min(Money.of("5.00"), Money.of("10.00")).toFixedString()).toBe("5.00");
    expect(Money.min(Money.of("10.00"), Money.of("5.00")).toFixedString()).toBe("5.00");
    expect(Money.max(Money.of("10.00"), Money.of("5.00")).toFixedString()).toBe("10.00");
  });

  it("rejects empty, non-numeric, non-finite, and invalid factor inputs with ValidationError", () => {
    expect(() => Money.of("")).toThrow(ValidationError);
    expect(() => Money.of("   ")).toThrow(ValidationError);
    expect(() => Money.of("abc")).toThrow(ValidationError);
    expect(() => Money.of("Infinity")).toThrow(ValidationError);
    expect(() => Money.of("-Infinity")).toThrow(ValidationError);
    expect(() => Money.of("NaN")).toThrow(ValidationError);
    expect(() => Money.of(Number.NaN)).toThrow(ValidationError);
    expect(() => Money.of(Number.POSITIVE_INFINITY)).toThrow(ValidationError);
    expect(() => Money.of(Number.NEGATIVE_INFINITY)).toThrow(ValidationError);
    expect(() => Money.of(new Decimal(Number.NaN))).toThrow(ValidationError);
    expect(() => Money.of({} as unknown as string)).toThrow(ValidationError);

    expect(() => Money.of("10.00").multiply(Number.NaN)).toThrow(ValidationError);
    expect(() => Money.of("10.00").multiply("")).toThrow(ValidationError);
    expect(() => Money.of("10.00").multiply("bad")).toThrow(ValidationError);
    expect(() => Money.of("10.00").multiply("Infinity")).toThrow(ValidationError);
    expect(() => Money.of("10.00").percentage(new Decimal(Number.NaN))).toThrow(ValidationError);
    expect(() => Money.of("10.00").percentage({} as unknown as string)).toThrow(ValidationError);
  });
});
