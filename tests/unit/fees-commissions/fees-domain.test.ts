import { ValidationError } from "../../../src/shared/errors";
import { FeeConfiguration } from "../../../src/modules/fees-commissions/domain/fee-configuration.entity";
import { Promotion } from "../../../src/modules/fees-commissions/domain/promotion.entity";
import { FeeCalculationEngine } from "../../../src/modules/fees-commissions/domain/fee-calculation.engine";

function makeFixedConfig(serviceId = "svc-elec", fixedFee = "2.50") {
  return FeeConfiguration.create({
    id: "cfg-fixed-1",
    serviceId,
    strategyType: "FIXED",
    fixedFee,
    isActive: true,
  });
}

function makePercentageConfig(
  serviceId = "svc-mobile",
  percentageRate = "1.5",
  minFee = "1.00",
) {
  return FeeConfiguration.create({
    id: "cfg-pct-1",
    serviceId,
    strategyType: "PERCENTAGE_MIN",
    percentageRate,
    minFee,
    isActive: true,
  });
}

function makeTieredConfig(
  serviceId = "svc-internet",
  tierThreshold = "200.00",
  feeUpToThreshold = "2.00",
  feeAboveThreshold = "4.00",
) {
  return FeeConfiguration.create({
    id: "cfg-tier-1",
    serviceId,
    strategyType: "TIERED",
    tierThreshold,
    feeUpToThreshold,
    feeAboveThreshold,
    isActive: true,
  });
}

describe("Fees & Commissions Domain Rules (RED -> GREEN -> REFACTOR)", () => {
  const engine = new FeeCalculationEngine();

  describe("Fixed Fee Rules (Electricity & Water)", () => {
    it("charges fixed 2.50 EGP for Electricity bills", () => {
      const config = makeFixedConfig("svc-elec", "2.50");
      const result = engine.calculateFee({
        billerId: "biller-elec",
        billAmount: "350.00",
        config,
      });

      expect(result.billAmount.toFixedString()).toBe("350.00");
      expect(result.feeAmount.toFixedString()).toBe("2.50");
      expect(result.totalAmount.toFixedString()).toBe("352.50");
      expect(result.strategyType).toBe("FIXED");
      expect(result.promotionApplied).toBe(false);
    });

    it("charges fixed 2.50 EGP for Water bills", () => {
      const config = makeFixedConfig("svc-water", "2.50");
      const result = engine.calculateFee({
        billerId: "biller-aqua",
        billAmount: "180.00",
        config,
      });

      expect(result.feeAmount.toFixedString()).toBe("2.50");
      expect(result.totalAmount.toFixedString()).toBe("182.50");
    });
  });

  describe("Percentage With Minimum Fee Rules (Mobile Top-Up)", () => {
    it("charges 1.5% when above the 1.00 EGP minimum (200.00 -> 3.00)", () => {
      const config = makePercentageConfig();
      const result = engine.calculateFee({
        billerId: "biller-topup",
        billAmount: "200.00",
        config,
      });

      expect(result.feeAmount.toFixedString()).toBe("3.00");
      expect(result.totalAmount.toFixedString()).toBe("203.00");
      expect(result.strategyType).toBe("PERCENTAGE_MIN");
    });

    it("applies ROUND_HALF_UP to 2 decimals before minimum floor (101.00 -> 1.52)", () => {
      const config = makePercentageConfig();
      // 1.5% of 101.00 = 1.515 -> 1.52
      const result = engine.calculateFee({
        billerId: "biller-topup",
        billAmount: "101.00",
        config,
      });

      expect(result.feeAmount.toFixedString()).toBe("1.52");
      expect(result.totalAmount.toFixedString()).toBe("102.52");
    });

    it("enforces 1.00 EGP minimum fee when percentage is lower (50.00 -> 1.00)", () => {
      const config = makePercentageConfig();
      // 1.5% of 50.00 = 0.75 < 1.00 -> 1.00
      const result = engine.calculateFee({
        billerId: "biller-topup",
        billAmount: "50.00",
        config,
      });

      expect(result.feeAmount.toFixedString()).toBe("1.00");
      expect(result.totalAmount.toFixedString()).toBe("51.00");
    });
  });

  describe("Tiered Fee Rules (Internet)", () => {
    it("charges 2.00 EGP up to and including 200.00 EGP", () => {
      const config = makeTieredConfig();

      const atBoundary = engine.calculateFee({
        billerId: "biller-netco",
        billAmount: "200.00",
        config,
      });
      expect(atBoundary.feeAmount.toFixedString()).toBe("2.00");
      expect(atBoundary.totalAmount.toFixedString()).toBe("202.00");

      const belowBoundary = engine.calculateFee({
        billerId: "biller-netco",
        billAmount: "120.00",
        config,
      });
      expect(belowBoundary.feeAmount.toFixedString()).toBe("2.00");
    });

    it("charges 4.00 EGP strictly above 200.00 EGP (200.01 -> 4.00)", () => {
      const config = makeTieredConfig();
      const result = engine.calculateFee({
        billerId: "biller-netco",
        billAmount: "200.01",
        config,
      });

      expect(result.feeAmount.toFixedString()).toBe("4.00");
      expect(result.totalAmount.toFixedString()).toBe("204.01");
      expect(result.strategyType).toBe("TIERED");
    });
  });

  describe("Promotion Window Rules (Inclusive UTC)", () => {
    const promoStart = new Date("2026-12-01T00:00:00.000Z");
    const promoEnd = new Date("2026-12-31T23:59:59.000Z");
    const promotion = Promotion.create({
      id: "promo-elec-dec",
      billerId: "biller-elec",
      startDate: promoStart,
      endDate: promoEnd,
      isActive: true,
    });

    it("waives the fee to 0.00 EGP for the promoted biller inside inclusive UTC boundaries", () => {
      const config = makeFixedConfig("svc-elec", "2.50");

      const atStart = engine.calculateFee({
        billerId: "biller-elec",
        billAmount: "350.00",
        config,
        promotion,
        at: promoStart,
      });
      expect(atStart.feeAmount.toFixedString()).toBe("0.00");
      expect(atStart.totalAmount.toFixedString()).toBe("350.00");
      expect(atStart.promotionApplied).toBe(true);
      expect(atStart.promotionId).toBe("promo-elec-dec");

      const atEnd = engine.calculateFee({
        billerId: "biller-elec",
        billAmount: "350.00",
        config,
        promotion,
        at: promoEnd,
      });
      expect(atEnd.feeAmount.toFixedString()).toBe("0.00");
      expect(atEnd.promotionApplied).toBe(true);
    });

    it("applies normal fee outside the UTC window, when inactive, or for another biller", () => {
      const config = makeFixedConfig("svc-elec", "2.50");

      const beforeWindow = engine.calculateFee({
        billerId: "biller-elec",
        billAmount: "350.00",
        config,
        promotion,
        at: new Date("2026-11-30T23:59:59.999Z"),
      });
      expect(beforeWindow.feeAmount.toFixedString()).toBe("2.50");
      expect(beforeWindow.promotionApplied).toBe(false);

      const afterWindow = engine.calculateFee({
        billerId: "biller-elec",
        billAmount: "350.00",
        config,
        promotion,
        at: new Date("2027-01-01T00:00:00.000Z"),
      });
      expect(afterWindow.feeAmount.toFixedString()).toBe("2.50");
      expect(afterWindow.promotionApplied).toBe(false);

      const otherBiller = engine.calculateFee({
        billerId: "biller-aqua",
        billAmount: "350.00",
        config,
        promotion,
        at: new Date("2026-12-15T12:00:00.000Z"),
      });
      expect(otherBiller.feeAmount.toFixedString()).toBe("2.50");
      expect(otherBiller.promotionApplied).toBe(false);

      const inactivePromo = Promotion.create({
        id: "promo-off",
        billerId: "biller-elec",
        startDate: promoStart,
        endDate: promoEnd,
        isActive: false,
      });
      const inactiveResult = engine.calculateFee({
        billerId: "biller-elec",
        billAmount: "350.00",
        config,
        promotion: inactivePromo,
        at: new Date("2026-12-15T12:00:00.000Z"),
      });
      expect(inactiveResult.feeAmount.toFixedString()).toBe("2.50");
      expect(inactiveResult.promotionApplied).toBe(false);
    });
  });

  describe("Agent Commission Rules (40% of service fee, ROUND_HALF_UP)", () => {
    it("calculates 40% of 2.50 EGP as 1.00 EGP", () => {
      const commission = engine.calculateCommission("2.50");
      expect(commission.commissionAmount.toFixedString()).toBe("1.00");
      expect(commission.commissionRate).toBe("40");
    });

    it("rounds 40% commission using ROUND_HALF_UP (1.52 -> 0.61)", () => {
      // 40% of 1.52 = 0.608 -> 0.61
      const commission = engine.calculateCommission("1.52");
      expect(commission.commissionAmount.toFixedString()).toBe("0.61");
    });

    it("returns 0.00 EGP commission when service fee is 0.00 (e.g., active promotion)", () => {
      const commission = engine.calculateCommission("0.00");
      expect(commission.commissionAmount.toFixedString()).toBe("0.00");
    });
  });

  describe("Exact Decimal Precision & Validation Invariants", () => {
    it("avoids floating-point drift on decimal additions", () => {
      const config = makeFixedConfig("svc-elec", "2.50");
      const result = engine.calculateFee({
        billerId: "biller-elec",
        billAmount: "19.99",
        config,
      });

      expect(result.totalAmount.toFixedString()).toBe("22.49");

      const pctConfig = makePercentageConfig("svc-mobile", "1.5", "1.00");
      const pctResult = engine.calculateFee({
        billerId: "biller-topup",
        billAmount: "100.10",
        config: pctConfig,
      });
      // 1.5% of 100.10 = 1.5015 -> 1.50; 100.10 + 1.50 = 101.60
      expect(pctResult.feeAmount.toFixedString()).toBe("1.50");
      expect(pctResult.totalAmount.toFixedString()).toBe("101.60");
    });

    it("rejects non-positive or non-finite bill amounts and negative fees/configs", () => {
      const config = makeFixedConfig();

      expect(() =>
        engine.calculateFee({ billerId: "b", billAmount: "0.00", config }),
      ).toThrow(ValidationError);
      expect(() =>
        engine.calculateFee({ billerId: "b", billAmount: "-10.00", config }),
      ).toThrow(ValidationError);
      expect(() =>
        engine.calculateFee({
          billerId: "b",
          billAmount: Number.NaN,
          config,
        }),
      ).toThrow(ValidationError);
      expect(() =>
        engine.calculateFee({
          billerId: "b",
          billAmount: Number.POSITIVE_INFINITY,
          config,
        }),
      ).toThrow(ValidationError);
      expect(() => engine.calculateCommission("-1.00")).toThrow(ValidationError);

      expect(() =>
        FeeConfiguration.create({
          id: "bad-fixed",
          serviceId: "s1",
          strategyType: "FIXED",
          fixedFee: "-2.50",
          isActive: true,
        }),
      ).toThrow(ValidationError);

      expect(() =>
        Promotion.create({
          id: "bad-promo",
          billerId: "b1",
          startDate: new Date("2026-12-10T00:00:00.000Z"),
          endDate: new Date("2026-12-10T00:00:00.000Z"),
          isActive: true,
        }),
      ).toThrow(ValidationError);
    });
  });
});
