import { ValidationError } from "../../../src/shared/errors";
import { Money } from "../../../src/shared/money";
import {
  CommissionCalculator,
  FeeConfiguration,
  FeeStrategyResolver,
  FixedFeeStrategy,
  PercentageWithMinFeeStrategy,
  Promotion,
  PromotionPolicy,
  TieredFeeStrategy,
  type FeeStrategyType,
} from "../../../src/modules/fees-commissions/domain";

describe("Fee Strategy Pattern Components", () => {
  it("resolves and executes each concrete FeeStrategy cleanly", () => {
    const resolver = new FeeStrategyResolver();

    const fixedCfg = FeeConfiguration.create({
      id: "c1",
      serviceId: "s1",
      strategyType: "FIXED",
      fixedFee: "2.50",
      isActive: true,
    });
    expect(resolver.resolve("FIXED")).toBeInstanceOf(FixedFeeStrategy);
    expect(
      resolver.resolve("FIXED").calculate(Money.of("100.00"), fixedCfg).toFixedString(),
    ).toBe("2.50");

    const pctCfg = FeeConfiguration.create({
      id: "c2",
      serviceId: "s2",
      strategyType: "PERCENTAGE_MIN",
      percentageRate: "1.5",
      minFee: "1.00",
      isActive: true,
    });
    expect(resolver.resolve("PERCENTAGE_MIN")).toBeInstanceOf(
      PercentageWithMinFeeStrategy,
    );
    expect(
      resolver
        .resolve("PERCENTAGE_MIN")
        .calculate(Money.of("101.00"), pctCfg)
        .toFixedString(),
    ).toBe("1.52");

    const tierCfg = FeeConfiguration.create({
      id: "c3",
      serviceId: "s3",
      strategyType: "TIERED",
      tierThreshold: "200.00",
      feeUpToThreshold: "2.00",
      feeAboveThreshold: "4.00",
      isActive: true,
    });
    expect(resolver.resolve("TIERED")).toBeInstanceOf(TieredFeeStrategy);
    expect(
      resolver.resolve("TIERED").calculate(Money.of("200.01"), tierCfg).toFixedString(),
    ).toBe("4.00");
  });

  it("throws ValidationError when resolving an unregistered strategy type", () => {
    const resolver = new FeeStrategyResolver([]);
    expect(() =>
      resolver.resolve("FIXED" as FeeStrategyType),
    ).toThrow(ValidationError);
  });

  it("evaluates promotion overlap and PromotionPolicy cleanly", () => {
    const policy = new PromotionPolicy();
    const promo = Promotion.create({
      id: "p1",
      billerId: "b1",
      startDate: new Date("2026-12-01T00:00:00Z"),
      endDate: new Date("2026-12-10T23:59:59Z"),
      isActive: true,
    });

    expect(policy.evaluate("b1", null)).toEqual({ applied: false });
    expect(
      policy.evaluate("b1", promo, new Date("2026-12-05T12:00:00Z")),
    ).toEqual({ applied: true, promotionId: "p1" });

    expect(
      promo.overlaps(
        new Date("2026-12-10T00:00:00Z"),
        new Date("2026-12-15T00:00:00Z"),
      ),
    ).toBe(true);
    expect(
      promo.overlaps(
        new Date("2026-12-11T00:00:00Z"),
        new Date("2026-12-15T00:00:00Z"),
      ),
    ).toBe(false);
  });

  it("validates custom commission rates cleanly in CommissionCalculator", () => {
    const calc = new CommissionCalculator();
    expect(() => calc.calculate("2.50", "-5")).toThrow(ValidationError);
    expect(calc.calculate("10.00", "25").commissionAmount.toFixedString()).toBe(
      "2.50",
    );
  });
});
