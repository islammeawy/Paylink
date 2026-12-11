import { ValidationError } from "../../../src/shared/errors";
import { Money } from "../../../src/shared/money";
import {
  BaseFraudCheckHandler,
  BlockedAccountHandler,
  DailyLimitHandler,
  FraudBlock,
  FraudChainContext,
  FraudCheckChainBuilder,
  FraudEvaluationDecision,
  FraudEvaluationEngine,
  FraudLimitsConfig,
  SingleTransactionBoundsHandler,
  VelocityCheckHandler,
  getRollingWindowStart,
  getUtcDayWindow,
} from "../../../src/modules/fraud-checks/domain";

class CustomPassHandler extends BaseFraudCheckHandler {
  handle(context: FraudChainContext): FraudEvaluationDecision {
    return this.passToNext(context);
  }
}

class CustomRejectHandler extends BaseFraudCheckHandler {
  handle(): FraudEvaluationDecision {
    return {
      allowed: false,
      reasonCode: "ACCOUNT_BLOCKED",
      message: "Custom handler rejected",
      shouldTriggerVelocityBlock: false,
      shouldRecordVelocityAttempt: false,
    };
  }
}

describe("Chain of Responsibility Components & Domain Edge Cases", () => {
  const rules = FraudLimitsConfig.createDefaults();
  const now = new Date("2026-12-11T12:00:00.000Z");

  const makeContext = (
    overrides: Partial<FraudChainContext> = {},
  ): FraudChainContext => ({
    customerId: "cust-chain",
    userTier: "BASIC",
    billAmount: Money.of("100.00"),
    dailyUsedAmount: Money.of("0.00"),
    activeBlock: null,
    recentAttemptsInWindow: 0,
    isIdempotentReplay: false,
    rules,
    now,
    ...overrides,
  });

  it("chains individual handlers via setNext and short-circuits at the failing node", () => {
    const blocked = new BlockedAccountHandler();
    const velocity = new VelocityCheckHandler();
    const bounds = new SingleTransactionBoundsHandler();
    const daily = new DailyLimitHandler();

    blocked.setNext(velocity).setNext(bounds).setNext(daily);

    const allowedDecision = blocked.handle(makeContext({ billAmount: Money.of("250.00") }));
    expect(allowedDecision.allowed).toBe(true);
    expect(allowedDecision.remainingDailyLimit?.toFixedString()).toBe("4750.00");

    const rejectedAtVelocity = blocked.handle(makeContext({ recentAttemptsInWindow: 5 }));
    expect(rejectedAtVelocity.allowed).toBe(false);
    expect(rejectedAtVelocity.reasonCode).toBe("VELOCITY_LIMIT_EXCEEDED");
    expect(rejectedAtVelocity.shouldTriggerVelocityBlock).toBe(true);
  });

  it("supports FraudCheckChainBuilder custom chains and rejects empty chains", () => {
    expect(() => FraudCheckChainBuilder.buildCustomChain([])).toThrow(ValidationError);

    const terminalPassChain = FraudCheckChainBuilder.buildCustomChain([
      new CustomPassHandler(),
    ]);
    const decision = terminalPassChain.handle(makeContext());
    expect(decision.allowed).toBe(true);
    expect(decision.shouldRecordVelocityAttempt).toBe(true);

    const engine = new FraudEvaluationEngine(
      FraudCheckChainBuilder.buildCustomChain([
        new DailyLimitHandler(),
        new CustomRejectHandler(),
      ]),
    );
    const engineDecision = engine.evaluate({
      customerId: "cust-1",
      userTier: "BASIC",
      billAmount: "50.00",
      dailyUsedAmount: "0.00",
      recentAttemptsInWindow: 0,
      rules,
      now,
    });
    expect(engineDecision.allowed).toBe(false);
    expect(engineDecision.message).toBe("Custom handler rejected");
  });

  it("validates FraudBlock creation, deactivation, expiration, and invalid inputs", () => {
    const active = FraudBlock.create({
      id: "blk-100",
      customerId: "cust-1",
      blockType: "MANUAL",
      reason: "Chargeback risk",
      isActive: true,
    });
    expect(active.isEffectiveAt(now)).toBe(true);

    const inactive = active.deactivate(now);
    expect(inactive.isActive).toBe(false);
    expect(inactive.isEffectiveAt(now)).toBe(false);

    expect(() =>
      FraudBlock.reconstitute({
        id: "blk-bad",
        customerId: "",
        blockType: "MANUAL",
        reason: "Missing customer",
        isActive: true,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      FraudBlock.create({
        id: "",
        customerId: "cust-1",
        blockType: "MANUAL",
        reason: "Missing id",
        isActive: true,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      FraudBlock.create({
        id: "blk-bad-type",
        customerId: "cust-1",
        blockType: "UNKNOWN" as "MANUAL",
        reason: "Invalid type",
        isActive: true,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      FraudBlock.create({
        id: "blk-bad-date",
        customerId: "cust-1",
        blockType: "VELOCITY",
        reason: "Bad date",
        blockedUntil: new Date("invalid"),
        isActive: true,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      FraudBlock.create({
        id: "blk-no-reason",
        customerId: "cust-1",
        blockType: "MANUAL",
        reason: "   ",
        isActive: true,
      }),
    ).toThrow(ValidationError);

    expect(() => active.isEffectiveAt(new Date("invalid"))).toThrow(ValidationError);
  });

  it("validates FraudLimitsConfig, UTC/rolling helpers, and FraudEvaluationEngine input guards", () => {
    const engine = new FraudEvaluationEngine();

    expect(() =>
      FraudLimitsConfig.create({
        basicDailyLimit: "5000.00",
        verifiedDailyLimit: "30000.00",
        minPaymentAmount: "5.00",
        maxPaymentAmount: "10000.00",
        velocityMaxAttempts: 0,
        velocityWindowSeconds: 60,
        velocityBlockMinutes: 10,
      }),
    ).toThrow(ValidationError);

    expect(() => getUtcDayWindow(new Date("invalid"))).toThrow(ValidationError);
    expect(() => getRollingWindowStart(new Date("invalid"), 60)).toThrow(ValidationError);
    expect(() => getRollingWindowStart(now, 0)).toThrow(ValidationError);

    expect(() =>
      engine.evaluate({
        customerId: "   ",
        userTier: "BASIC",
        billAmount: "50.00",
        dailyUsedAmount: "0.00",
        recentAttemptsInWindow: 0,
        rules,
        now,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      engine.evaluate({
        customerId: "cust-1",
        userTier: "BASIC",
        billAmount: "50.00",
        dailyUsedAmount: "0.00",
        recentAttemptsInWindow: -1,
        rules,
        now,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      engine.evaluate({
        customerId: "cust-1",
        userTier: "BASIC",
        billAmount: "-5.00",
        dailyUsedAmount: "0.00",
        recentAttemptsInWindow: 0,
        rules,
        now,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      engine.evaluate({
        customerId: "cust-1",
        userTier: "BASIC",
        billAmount: "50.00",
        dailyUsedAmount: "-1.00",
        recentAttemptsInWindow: 0,
        rules,
        now,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      engine.evaluate({
        customerId: "cust-1",
        userTier: "BASIC",
        billAmount: "50.00",
        dailyUsedAmount: "0.00",
        recentAttemptsInWindow: 0,
        rules,
        now: new Date("invalid"),
      }),
    ).toThrow(ValidationError);

    // When prior daily spend already exceeded current (lowered) limit, remainingDailyLimit clamps to 0.00
    const overPrior = engine.evaluate({
      customerId: "cust-1",
      userTier: "BASIC",
      billAmount: "50.00",
      dailyUsedAmount: "6000.00",
      recentAttemptsInWindow: 0,
      rules,
      now,
    });
    expect(overPrior.allowed).toBe(false);
    expect(overPrior.reasonCode).toBe("DAILY_LIMIT_EXCEEDED");
    expect(overPrior.remainingDailyLimit?.toFixedString()).toBe("0.00");
  });
});
