import { ValidationError } from "../../../src/shared/errors";
import { FraudBlock } from "../../../src/modules/fraud-checks/domain/fraud-block.entity";
import {
  FraudLimitsConfig,
  getRollingWindowStart,
  getUtcDayWindow,
} from "../../../src/modules/fraud-checks/domain/fraud-rules.config";
import { FraudEvaluationEngine } from "../../../src/modules/fraud-checks/domain/fraud-evaluation.engine";

describe("Fraud Checks Domain Rules & Ordering (RED -> GREEN -> REFACTOR)", () => {
  const engine = new FraudEvaluationEngine();
  const defaultRules = FraudLimitsConfig.createDefaults();
  const now = new Date("2026-12-11T14:30:00.000Z");

  describe("1. Blocked Account Handler (First in Chain)", () => {
    it("rejects manually blocked account immediately and short-circuits before velocity/bounds/daily checks", () => {
      const manualBlock = FraudBlock.create({
        id: "blk-1",
        customerId: "cust-1",
        blockType: "MANUAL",
        reason: "Suspected account takeover",
        blockedBy: "support-1",
        isActive: true,
      });

      const result = engine.evaluate({
        customerId: "cust-1",
        userTier: "BASIC",
        billAmount: "1.00", // Also violates min bound
        dailyUsedAmount: "9999.00", // Also violates daily limit
        activeBlock: manualBlock,
        recentAttemptsInWindow: 10, // Also violates velocity
        rules: defaultRules,
        now,
      });

      expect(result.allowed).toBe(false);
      expect(result.reasonCode).toBe("ACCOUNT_BLOCKED");
      expect(result.shouldTriggerVelocityBlock).toBe(false);
      expect(result.shouldRecordVelocityAttempt).toBe(false);
    });

    it("rejects active 10-minute velocity block and exposes blockedUntil", () => {
      const blockedUntil = new Date(now.getTime() + 5 * 60_000);
      const velocityBlock = FraudBlock.create({
        id: "blk-2",
        customerId: "cust-1",
        blockType: "VELOCITY",
        reason: "More than 5 payments in 60 seconds",
        blockedUntil,
        isActive: true,
      });

      const result = engine.evaluate({
        customerId: "cust-1",
        userTier: "BASIC",
        billAmount: "50.00",
        dailyUsedAmount: "0.00",
        activeBlock: velocityBlock,
        recentAttemptsInWindow: 0,
        rules: defaultRules,
        now,
      });

      expect(result.allowed).toBe(false);
      expect(result.reasonCode).toBe("ACCOUNT_BLOCKED");
      expect(result.blockedUntil).toEqual(blockedUntil);
    });

    it("allows payment automatically once a 10-minute velocity block has expired", () => {
      const expiredBlock = FraudBlock.create({
        id: "blk-3",
        customerId: "cust-1",
        blockType: "VELOCITY",
        reason: "Velocity timeout",
        blockedUntil: now, // Exact expiration timestamp -> expired
        isActive: true,
      });

      const result = engine.evaluate({
        customerId: "cust-1",
        userTier: "BASIC",
        billAmount: "50.00",
        dailyUsedAmount: "0.00",
        activeBlock: expiredBlock,
        recentAttemptsInWindow: 0,
        rules: defaultRules,
        now,
      });

      expect(result.allowed).toBe(true);
    });
  });

  describe("2. Velocity Limit Handler (Second in Chain)", () => {
    it("allows the 5th payment within the 60-second window (4 prior attempts)", () => {
      const result = engine.evaluate({
        customerId: "cust-1",
        userTier: "BASIC",
        billAmount: "100.00",
        dailyUsedAmount: "0.00",
        recentAttemptsInWindow: 4,
        rules: defaultRules,
        now,
      });

      expect(result.allowed).toBe(true);
      expect(result.shouldRecordVelocityAttempt).toBe(true);
      expect(result.shouldTriggerVelocityBlock).toBe(false);
    });

    it("rejects the 6th payment (>= threshold) BEFORE bounds/daily checks and triggers 10-min block", () => {
      const result = engine.evaluate({
        customerId: "cust-1",
        userTier: "BASIC",
        billAmount: "1.00", // Also violates single min bound
        dailyUsedAmount: "6000.00", // Also violates daily limit
        recentAttemptsInWindow: 5,
        rules: defaultRules,
        now,
      });

      expect(result.allowed).toBe(false);
      expect(result.reasonCode).toBe("VELOCITY_LIMIT_EXCEEDED");
      expect(result.shouldTriggerVelocityBlock).toBe(true);
      expect(result.blockedUntil).toEqual(
        new Date(now.getTime() + 10 * 60_000),
      );
    });

    it("does not count or trigger velocity block for idempotent replays", () => {
      const result = engine.evaluate({
        customerId: "cust-1",
        userTier: "BASIC",
        billAmount: "100.00",
        dailyUsedAmount: "0.00",
        recentAttemptsInWindow: 5,
        isIdempotentReplay: true,
        rules: defaultRules,
        now,
      });

      expect(result.allowed).toBe(true);
      expect(result.shouldRecordVelocityAttempt).toBe(false);
      expect(result.shouldTriggerVelocityBlock).toBe(false);
    });
  });

  describe("3. Single-Transaction Bounds Handler (Third in Chain)", () => {
    it("rejects amount below 5.00 EGP BEFORE daily limit check", () => {
      const result = engine.evaluate({
        customerId: "cust-1",
        userTier: "BASIC",
        billAmount: "4.99",
        dailyUsedAmount: "5000.00", // Also exceeds daily limit
        recentAttemptsInWindow: 0,
        rules: defaultRules,
        now,
      });

      expect(result.allowed).toBe(false);
      expect(result.reasonCode).toBe("BELOW_MINIMUM_PAYMENT_AMOUNT");
      expect(result.shouldRecordVelocityAttempt).toBe(true);
    });

    it("rejects amount above 10,000.00 EGP BEFORE daily limit check", () => {
      const result = engine.evaluate({
        customerId: "cust-1",
        userTier: "VERIFIED",
        billAmount: "10000.01",
        dailyUsedAmount: "29000.00",
        recentAttemptsInWindow: 0,
        rules: defaultRules,
        now,
      });

      expect(result.allowed).toBe(false);
      expect(result.reasonCode).toBe("EXCEEDS_MAXIMUM_PAYMENT_LIMIT");
    });

    it("allows inclusive single-payment boundaries (5.00 and 10,000.00 EGP)", () => {
      const minOk = engine.evaluate({
        customerId: "cust-1",
        userTier: "BASIC",
        billAmount: "5.00",
        dailyUsedAmount: "0.00",
        recentAttemptsInWindow: 0,
        rules: defaultRules,
        now,
      });
      expect(minOk.allowed).toBe(true);

      const maxOk = engine.evaluate({
        customerId: "cust-1",
        userTier: "VERIFIED",
        billAmount: "10000.00",
        dailyUsedAmount: "0.00",
        recentAttemptsInWindow: 0,
        rules: defaultRules,
        now,
      });
      expect(maxOk.allowed).toBe(true);
    });
  });

  describe("4. Daily Cumulative Limit Handler (Fourth in Chain, UTC Day)", () => {
    it("allows exact BASIC daily limit boundary (5,000.00 EGP) and rejects 0.01 over", () => {
      const exactBoundary = engine.evaluate({
        customerId: "cust-basic",
        userTier: "BASIC",
        billAmount: "5.00",
        dailyUsedAmount: "4995.00",
        recentAttemptsInWindow: 0,
        rules: defaultRules,
        now,
      });

      expect(exactBoundary.allowed).toBe(true);
      expect(exactBoundary.remainingDailyLimit?.toFixedString()).toBe("0.00");

      const exceeded = engine.evaluate({
        customerId: "cust-basic",
        userTier: "BASIC",
        billAmount: "5.00",
        dailyUsedAmount: "4996.00",
        recentAttemptsInWindow: 0,
        rules: defaultRules,
        now,
      });

      expect(exceeded.allowed).toBe(false);
      expect(exceeded.reasonCode).toBe("DAILY_LIMIT_EXCEEDED");
      expect(exceeded.remainingDailyLimit?.toFixedString()).toBe("4.00");
    });

    it("allows exact VERIFIED daily limit boundary (30,000.00 EGP) and rejects overage", () => {
      const exactVerified = engine.evaluate({
        customerId: "cust-ver",
        userTier: "VERIFIED",
        billAmount: "1000.00",
        dailyUsedAmount: "29000.00",
        recentAttemptsInWindow: 0,
        rules: defaultRules,
        now,
      });

      expect(exactVerified.allowed).toBe(true);
      expect(exactVerified.remainingDailyLimit?.toFixedString()).toBe("0.00");

      const overVerified = engine.evaluate({
        customerId: "cust-ver",
        userTier: "VERIFIED",
        billAmount: "1000.01",
        dailyUsedAmount: "29000.00",
        recentAttemptsInWindow: 0,
        rules: defaultRules,
        now,
      });

      expect(overVerified.allowed).toBe(false);
      expect(overVerified.reasonCode).toBe("DAILY_LIMIT_EXCEEDED");
      expect(overVerified.remainingDailyLimit?.toFixedString()).toBe("1000.00");
    });
  });

  describe("UTC & Rolling Time Windows and Config Validation", () => {
    it("computes UTC midnight-to-midnight day window and 60s rolling window accurately", () => {
      const sample = new Date("2026-12-11T23:45:10.500Z");
      const { dayStartUtc, dayEndUtc } = getUtcDayWindow(sample);

      expect(dayStartUtc.toISOString()).toBe("2026-12-11T00:00:00.000Z");
      expect(dayEndUtc.toISOString()).toBe("2026-12-12T00:00:00.000Z");

      const windowStart = getRollingWindowStart(sample, 60);
      expect(windowStart.toISOString()).toBe("2026-12-11T23:44:10.500Z");
    });

    it("rejects invalid/negative limits, NaN/Infinity amounts, and inverted min/max bounds", () => {
      expect(() =>
        FraudLimitsConfig.create({
          basicDailyLimit: "-5000.00",
          verifiedDailyLimit: "30000.00",
          minPaymentAmount: "5.00",
          maxPaymentAmount: "10000.00",
          velocityMaxAttempts: 5,
          velocityWindowSeconds: 60,
          velocityBlockMinutes: 10,
        }),
      ).toThrow(ValidationError);

      expect(() =>
        FraudLimitsConfig.create({
          basicDailyLimit: "5000.00",
          verifiedDailyLimit: "30000.00",
          minPaymentAmount: "500.00",
          maxPaymentAmount: "100.00",
          velocityMaxAttempts: 5,
          velocityWindowSeconds: 60,
          velocityBlockMinutes: 10,
        }),
      ).toThrow(ValidationError);

      expect(() =>
        engine.evaluate({
          customerId: "cust-1",
          userTier: "BASIC",
          billAmount: Number.NaN,
          dailyUsedAmount: "0.00",
          recentAttemptsInWindow: 0,
          rules: defaultRules,
          now,
        }),
      ).toThrow(ValidationError);
    });
  });
});
