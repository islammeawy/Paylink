# Design Pattern Documentation: Strategy Pattern (`fees-commissions`)

- **Pattern Name:** Strategy (+ Resolver & Policy Composition)
- **Category:** Behavioral (GoF)
- **Role / Author:** Student 2 (Business Rules & Configuration Owner)
- **Module & Repository Path:** `src/modules/fees-commissions/` ([domain/](../../src/modules/fees-commissions/domain/index.ts))
- **TDD & Refactoring Commits (`feature/fees-and-commissions`, PR #5 `c62ae60`):**
  - **RED:** `d972dcd` — `test(fees-commissions): add failing domain unit tests for fees, promotions, and commissions`
  - **GREEN ("Code Before"):** `7e08029` — `feat(fees-commissions): implement initial procedural fee calculator before Strategy refactoring`
  - **REFACTOR ("Code After"):** `baa74a5` — `refactor(fees-commissions): refactor fee calculation into Strategy pattern`
  - **Infra & Runtime API:** `a83c4dc` — `feat(fees-commissions): add Prisma repository, runtime admin API, and integration/E2E tests`

---

## 1. Problem Solved & Architectural Context

PayLink calculates customer service fees and agent commissions across four utility verticals with distinct pricing models, zero-fee promotions, and strict financial precision invariants:

1. **Electricity (`FIXED`):** Flat `2.50 EGP` service fee.
2. **Water (`FIXED`):** Flat `2.50 EGP` service fee.
3. **Mobile Top-Up (`PERCENTAGE_MIN`):** `1.5%` rounded `HALF_UP` to 2 decimals **before** enforcing the `1.00 EGP` minimum floor (`101.00 -> 1.52 EGP`, `50.00 -> 1.00 EGP`).
4. **Internet (`TIERED`):** `2.00 EGP` up to `200.00 EGP` inclusive; `4.00 EGP` strictly above `200.00 EGP`.
5. **Biller Promotions:** Active inclusive UTC promotion windows (`startDate <= at <= endDate`) override the customer fee to `0.00 EGP`.
6. **Agent Commission:** Retail agents earn `40%` (`ROUND_HALF_UP`) of the actual charged fee (`0.00 EGP` when a promotion waives the fee).
7. **Hard Case #8 (Runtime Modifiability):** Adding new billers/services reusing configured strategies (`FIXED`, `PERCENTAGE_MIN`, `TIERED`) must require **zero** code changes, and introducing a future fee structure (e.g., progressive brackets) must not modify existing fee calculation strategies.

Putting every fee formula inside a monolithic `if / else if` block in `FeeCalculationEngine` violates the **Single Responsibility Principle (SRP)** and **Open/Closed Principle (OCP)**: every change to rounding, threshold validation, or a new strategy edits the same branching method, increasing regression risk across unrelated utilities.

---

## 2. Code "Before" Refactoring (Commit `7e08029`)

In the initial GREEN commit (`7e08029`), `FeeCalculationEngine` handled promotion evaluation, strategy branching (`if/else`), all three fee formulas, and agent commission calculation inline in one procedural class:

```ts
// Commit 7e08029 — src/modules/fees-commissions/domain/fee-calculation.engine.ts
export class FeeCalculationEngine {
  calculateFee(input: CalculateFeeDomainInput): FeeDomainResult {
    const billAmount = Money.of(input.billAmount);
    if (!billAmount.isPositive()) {
      throw new ValidationError(
        "Bill amount must be greater than 0.00 EGP",
        "INVALID_BILL_AMOUNT",
      );
    }

    const evaluatedAt = input.at ?? new Date();
    const promo = input.promotion;

    if (
      promo &&
      promo.isActive &&
      promo.billerId === input.billerId &&
      evaluatedAt.getTime() >= promo.startDate.getTime() &&
      evaluatedAt.getTime() <= promo.endDate.getTime()
    ) {
      const zeroFee = Money.zero();
      return {
        billAmount,
        feeAmount: zeroFee,
        totalAmount: billAmount.add(zeroFee),
        strategyType: input.config.strategyType,
        promotionApplied: true,
        promotionId: promo.id,
      };
    }

    let feeAmount: Money;
    if (input.config.strategyType === "FIXED") {
      if (!input.config.fixedFee) {
        throw new ValidationError("Missing fixedFee for FIXED strategy", "INVALID_FEE_CONFIG");
      }
      feeAmount = input.config.fixedFee.round(2);
    } else if (input.config.strategyType === "PERCENTAGE_MIN") {
      if (!input.config.percentageRate || !input.config.minFee) {
        throw new ValidationError(
          "Missing percentageRate or minFee for PERCENTAGE_MIN strategy",
          "INVALID_FEE_CONFIG",
        );
      }
      const computedPercentage = billAmount.percentage(
        input.config.percentageRate.toDecimal(),
        2,
      );
      feeAmount = Money.max(computedPercentage, input.config.minFee.round(2));
    } else if (input.config.strategyType === "TIERED") {
      if (
        !input.config.tierThreshold ||
        !input.config.feeUpToThreshold ||
        !input.config.feeAboveThreshold
      ) {
        throw new ValidationError(
          "Missing tiered fee thresholds for TIERED strategy",
          "INVALID_FEE_CONFIG",
        );
      }
      feeAmount = billAmount.lessThanOrEqual(input.config.tierThreshold)
        ? input.config.feeUpToThreshold.round(2)
        : input.config.feeAboveThreshold.round(2);
    } else {
      throw new ValidationError(
        `Unsupported fee strategy type: ${String(input.config.strategyType)}`,
        "UNSUPPORTED_FEE_STRATEGY",
      );
    }

    return {
      billAmount,
      feeAmount,
      totalAmount: billAmount.add(feeAmount),
      strategyType: input.config.strategyType,
      promotionApplied: false,
    };
  }
}
```

### Real Git Diff Summary (`git diff --stat 7e08029 baa74a5`)

```text
 docs/prompt-log.md                                 |   1 +
 .../domain/commission.calculator.ts                |  43 ++++++++
 .../domain/fee-calculation.engine.ts               | 111 +++++----------------
 .../domain/fee-strategy.interface.ts               |  10 ++
 .../domain/fee-strategy.resolver.ts                |  33 ++++++
 .../fees-commissions/domain/fixed-fee.strategy.ts  |  19 ++++
 src/modules/fees-commissions/domain/index.ts       |  15 ++-
 .../domain/percentage-with-min-fee.strategy.ts     |  24 +++++
 .../fees-commissions/domain/promotion.policy.ts    |  27 +++++
 .../fees-commissions/domain/tiered-fee.strategy.ts |  25 +++++
 .../fees-commissions/strategy-components.test.ts   | 107 ++++++++++++++++++++
 11 files changed, 330 insertions(+), 85 deletions(-)
```

---

## 3. AI Prompt, Suggestion Critique & Fixes Applied

### Prompt Used
> `Refactor the monolithic procedural FeeCalculationEngine (commit 7e08029) into the Strategy pattern in src/modules/fees-commissions/domain/ (FeeStrategy, FixedFeeStrategy, PercentageWithMinFeeStrategy, TieredFeeStrategy, FeeStrategyResolver, PromotionPolicy, CommissionCalculator) using Money and keeping existing unit tests green.`

### Engineering Critique & Issues Caught / Fixed
1. **Rejected Duplicating Promotion Checks Inside Strategies:** Earlier AI proposals checked promotion windows inside each strategy or created a `PromotionalZeroFeeStrategy` that bypassed `FeeConfiguration.strategyType`. We rejected that and separated `PromotionPolicy` before strategy dispatch so `FeeDomainResult.strategyType` still reports the underlying configured strategy cleanly and promotion rules live in exactly one place.
2. **Enforced Exact `decimal.js` Math & Ordering (`Money` VO):** Replaced all native JavaScript `number` arithmetic (which exhibits `0.1 + 0.2 !== 0.3` drift) with `Money.percentage(..., 2)` using `ROUND_HALF_UP`, explicitly rounding percentage results **before** applying `Money.max(..., config.minFee)` per Ambiguity 11.
3. **Preserved Strict Domain Independence (Rule 1):** Zero NestJS (`@nestjs/*`) or Prisma imports exist in `domain/`. In the subsequent API stage (`a83c4dc`), we also caught an ESLint cross-module import error (`no-restricted-imports`) and extracted `AdminRoleGuard` to `src/shared/security/`.

---

## 4. Code "After" Refactoring (Commit `baa74a5`)

### Strategy Interface & Concrete Strategies

```ts
// src/modules/fees-commissions/domain/fee-strategy.interface.ts
export interface FeeStrategy {
  readonly type: FeeStrategyType;
  calculate(billAmount: Money, config: FeeConfiguration): Money;
}
```

```ts
// fixed-fee.strategy.ts
export class FixedFeeStrategy implements FeeStrategy {
  readonly type = "FIXED" as const;

  calculate(_billAmount: Money, config: FeeConfiguration): Money {
    if (!config.fixedFee) {
      throw new ValidationError(
        "fixedFee is required for FixedFeeStrategy",
        "INVALID_FEE_CONFIG",
      );
    }
    return config.fixedFee.round(2);
  }
}

// percentage-with-min-fee.strategy.ts
export class PercentageWithMinFeeStrategy implements FeeStrategy {
  readonly type = "PERCENTAGE_MIN" as const;

  calculate(billAmount: Money, config: FeeConfiguration): Money {
    if (!config.percentageRate || !config.minFee) {
      throw new ValidationError(
        "percentageRate and minFee are required for PercentageWithMinFeeStrategy",
        "INVALID_FEE_CONFIG",
      );
    }
    const roundedPercentageFee = billAmount.percentage(
      config.percentageRate.toDecimal(),
      2,
    );
    return Money.max(roundedPercentageFee, config.minFee.round(2));
  }
}

// tiered-fee.strategy.ts
export class TieredFeeStrategy implements FeeStrategy {
  readonly type = "TIERED" as const;

  calculate(billAmount: Money, config: FeeConfiguration): Money {
    if (!config.tierThreshold || !config.feeUpToThreshold || !config.feeAboveThreshold) {
      throw new ValidationError(
        "tierThreshold, feeUpToThreshold, and feeAboveThreshold are required for TieredFeeStrategy",
        "INVALID_FEE_CONFIG",
      );
    }
    return billAmount.lessThanOrEqual(config.tierThreshold)
      ? config.feeUpToThreshold.round(2)
      : config.feeAboveThreshold.round(2);
  }
}
```

### Resolver & Refactored Engine (`git diff 7e08029 baa74a5`)

```diff
--- a/src/modules/fees-commissions/domain/fee-calculation.engine.ts
+++ b/src/modules/fees-commissions/domain/fee-calculation.engine.ts
 export class FeeCalculationEngine {
+  constructor(
+    private readonly strategyResolver: FeeStrategyResolver = new FeeStrategyResolver(),
+    private readonly promotionPolicy: PromotionPolicy = new PromotionPolicy(),
+    private readonly commissionCalculator: CommissionCalculator = new CommissionCalculator(),
+  ) {}
+
   calculateFee(input: CalculateFeeDomainInput): FeeDomainResult {
@@ -43,16 +52,13 @@ export class FeeCalculationEngine {
-    const evaluatedAt = input.at ?? new Date();
-    const promo = input.promotion;
-    if (promo && promo.isActive && ...) {
+    const promoResult = this.promotionPolicy.evaluate(
+      input.billerId,
+      input.promotion,
+      input.at ?? new Date(),
+    );
+    if (promoResult.applied) {
       ...
     }

-    let feeAmount: Money;
-    if (input.config.strategyType === "FIXED") { ... }
-    else if (input.config.strategyType === "PERCENTAGE_MIN") { ... }
-    else if (input.config.strategyType === "TIERED") { ... }
-    else { throw new ValidationError(...); }
+    const strategy = this.strategyResolver.resolve(input.config.strategyType);
+    const feeAmount = strategy.calculate(billAmount, input.config);
```

---

## 5. Class Structure Diagram

```mermaid
classDiagram
    class FeeCalculationEngine {
        -FeeStrategyResolver strategyResolver
        -PromotionPolicy promotionPolicy
        -CommissionCalculator commissionCalculator
        +calculateFee(input) FeeDomainResult
        +calculateCommission(fee, rate) CommissionDomainResult
    }
    class PromotionPolicy {
        +evaluate(billerId, promotion, at) PromotionEvaluation
    }
    class CommissionCalculator {
        +calculate(feeInput, ratePercent) CommissionDomainResult
    }
    class FeeStrategyResolver {
        -ReadonlyMap strategies
        +resolve(strategyType) FeeStrategy
    }
    class FeeStrategy {
        <<interface>>
        +FeeStrategyType type
        +calculate(billAmount, config) Money
    }
    class FixedFeeStrategy {
        +calculate(billAmount, config) Money
    }
    class PercentageWithMinFeeStrategy {
        +calculate(billAmount, config) Money
    }
    class TieredFeeStrategy {
        +calculate(billAmount, config) Money
    }

    FeeCalculationEngine --> PromotionPolicy
    FeeCalculationEngine --> FeeStrategyResolver
    FeeCalculationEngine --> CommissionCalculator
    FeeStrategyResolver o--> FeeStrategy
    FeeStrategy <|.. FixedFeeStrategy
    FeeStrategy <|.. PercentageWithMinFeeStrategy
    FeeStrategy <|.. TieredFeeStrategy
```

## 6. SOLID Benefits & Verification
- **Single Responsibility (SRP):** Each fee formula, promotion evaluation rule, commission rule, and strategy lookup lives in its own small, pure TypeScript class.
- **Open/Closed (OCP):** Runtime onboarding of new billers/services (Hard Case #8) binds existing DB strategies without code changes, and new calculation strategies can be registered via `FeeStrategyResolver` without editing `FixedFeeStrategy`, `PercentageWithMinFeeStrategy`, or `TieredFeeStrategy`.
- **Non-weakening TDD Proof:** All original tests in `tests/unit/fees-commissions/fees-domain.test.ts` (`d972dcd`) continued passing verbatim without modification across `7e08029` -> `baa74a5`, supplemented by component isolation tests in `tests/unit/fees-commissions/strategy-components.test.ts` (**93.46%** domain line coverage).
