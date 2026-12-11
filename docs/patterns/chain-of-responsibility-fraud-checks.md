# Design Pattern Documentation: Chain of Responsibility (`fraud-checks`)

- **Pattern Name:** Chain of Responsibility
- **Category:** Behavioral (GoF)
- **Role / Author:** Student 2 (Business Rules & Configuration Owner)
- **Module & Repository Path:** `src/modules/fraud-checks/` ([domain/](../../src/modules/fraud-checks/domain/index.ts))
- **TDD, Refactoring & Concurrency Commits (`feature/fraud-checks` PR #6 `73dab17` + `fix/fraud-concurrency` PR #7 `342ae57`):**
  - **RED:** `b2beec7` — `test(fraud-checks): add failing domain unit tests for fraud check rules and ordering`
  - **GREEN ("Code Before"):** `a15e776` — `feat(fraud-checks): implement initial procedural fraud checker before Chain of Responsibility refactoring`
  - **REFACTOR ("After"):** `d7a6103` — `refactor(fraud-checks): refactor fraud evaluation into Chain of Responsibility pattern`
  - **Infra & Runtime API:** `1030d3e` — `feat(fraud-checks): add Prisma repository, runtime admin API, and integration/E2E tests`
  - **Concurrency Fix:** `81a8e30` — `fix(fraud-checks): make velocity check atomic and prevent stale config overwrites`

---

## 1. Problem Solved & Canonical Check Ordering

Before authorizing any wallet hold or external biller dispatch, PayLink executes four pre-flight risk checks strictly in deterministic order, short-circuiting on the first violation:

1. **Blocked Account (`ACCOUNT_BLOCKED`):** Active manual support/admin blocks or unexpired automated velocity blocks immediately reject without incrementing velocity counters (`shouldRecordVelocityAttempt = false`).
2. **Velocity Limit (`VELOCITY_LIMIT_EXCEEDED`):** More than 5 non-replayed attempts within a 60-second rolling window (`recentAttemptsInWindow >= 5`) rejects and triggers a 10-minute `VELOCITY` block (`idempotent` retries are exempt).
3. **Single-Transaction Bounds (`BELOW_MINIMUM_PAYMENT_AMOUNT` / `EXCEEDS_MAXIMUM_PAYMENT_LIMIT`):** Enforces global `[5.00, 10000.00]` EGP bounds (configurable in `system_configs`) **before** evaluating daily limits.
4. **Daily Cumulative UTC Limit (`DAILY_LIMIT_EXCEEDED`):** Evaluates `dailyUsedAmount + billAmount <= tierDailyLimit` (`5,000.00 EGP` BASIC / `30,000.00 EGP` VERIFIED) over UTC midnight-to-midnight windows.

Implementing these sequential short-circuit rules as nested conditionals in a single `evaluate()` method couples rule execution logic, makes reordering or inserting future compliance checks (e.g., AML/sanctions screening) error-prone, and prevents unit-testing individual handlers in isolation.

---

## 2. Code "Before" Refactoring (Commit `a15e776`)

In the initial GREEN commit (`a15e776`), `FraudEvaluationEngine.evaluate()` embedded all four fraud rules and ordering flags inside a single monolithic `if / else if` cascade:

```ts
// Commit a15e776 — src/modules/fraud-checks/domain/fraud-evaluation.engine.ts
export class FraudEvaluationEngine {
  evaluate(input: FraudEvaluationInput): FraudEvaluationDecision {
    // ... input validation omitted ...
    const isReplay = Boolean(input.isIdempotentReplay);

    // 1. Blocked User/Account check
    if (input.activeBlock && input.activeBlock.isEffectiveAt(now)) {
      return {
        allowed: false,
        reasonCode: "ACCOUNT_BLOCKED",
        message: input.activeBlock.reason,
        blockedUntil: input.activeBlock.blockedUntil ?? undefined,
        shouldTriggerVelocityBlock: false,
        shouldRecordVelocityAttempt: false,
      };
    }

    // 2. Velocity check (skip for idempotent replays)
    if (!isReplay && input.recentAttemptsInWindow >= input.rules.velocityMaxAttempts) {
      const blockedUntil = new Date(
        now.getTime() + input.rules.velocityBlockMinutes * 60_000,
      );
      return {
        allowed: false,
        reasonCode: "VELOCITY_LIMIT_EXCEEDED",
        message: `More than ${input.rules.velocityMaxAttempts} payment attempts within ${input.rules.velocityWindowSeconds} seconds`,
        blockedUntil,
        shouldTriggerVelocityBlock: true,
        shouldRecordVelocityAttempt: true,
      };
    }

    // 3. Single-transaction min/max bounds check
    if (billAmount.lessThan(input.rules.minPaymentAmount)) {
      return {
        allowed: false,
        reasonCode: "BELOW_MINIMUM_PAYMENT_AMOUNT",
        message: `Payment amount ${billAmount.toFixedString()} EGP is below minimum ${input.rules.minPaymentAmount.toFixedString()} EGP`,
        shouldTriggerVelocityBlock: false,
        shouldRecordVelocityAttempt: !isReplay,
      };
    } else if (billAmount.greaterThan(input.rules.maxPaymentAmount)) {
      return {
        allowed: false,
        reasonCode: "EXCEEDS_MAXIMUM_PAYMENT_LIMIT",
        message: `Payment amount ${billAmount.toFixedString()} EGP exceeds maximum ${input.rules.maxPaymentAmount.toFixedString()} EGP`,
        shouldTriggerVelocityBlock: false,
        shouldRecordVelocityAttempt: !isReplay,
      };
    }

    // 4. Daily cumulative UTC limit check
    const dailyLimit = input.rules.getDailyLimitForTier(input.userTier);
    const projectedDailyTotal = dailyUsed.add(billAmount);

    if (projectedDailyTotal.greaterThan(dailyLimit)) {
      const remainingBeforeBill = dailyLimit.subtract(dailyUsed);
      return {
        allowed: false,
        reasonCode: "DAILY_LIMIT_EXCEEDED",
        message: `${input.userTier} daily limit of ${dailyLimit.toFixedString()} EGP exceeded`,
        remainingDailyLimit: remainingBeforeBill.isNegative()
          ? Money.zero()
          : remainingBeforeBill,
        shouldTriggerVelocityBlock: false,
        shouldRecordVelocityAttempt: !isReplay,
      };
    }

    return {
      allowed: true,
      remainingDailyLimit: dailyLimit.subtract(projectedDailyTotal),
      shouldTriggerVelocityBlock: false,
      shouldRecordVelocityAttempt: !isReplay,
    };
  }
}
```

### Real Git Diff Summary (`git diff --stat a15e776 d7a6103`)

```text
 docs/prompt-log.md                                 |   1 +
 .../fraud-checks/domain/blocked-account.handler.ts |  26 ++
 .../fraud-checks/domain/daily-limit.handler.ts     |  38 +++
 .../domain/fraud-check-chain.builder.ts            |  36 +++
 .../fraud-checks/domain/fraud-check-handler.ts     |  70 ++++++
 .../fraud-checks/domain/fraud-evaluation.engine.ts | 119 +++-------
 src/modules/fraud-checks/domain/index.ts           |  22 +-
 .../domain/single-transaction-bounds.handler.ts    |  34 +++
 .../fraud-checks/domain/velocity-check.handler.ts  |  33 +++
 tests/unit/fraud-checks/chain-components.test.ts   | 264 +++++++++++++++++++++
 10 files changed, 547 insertions(+), 96 deletions(-)
```

---

## 3. AI Prompt, Issues Caught & Fixes Applied

### Prompt Used
> `Refactor initial procedural fraud evaluator (Before commit a15e776) into Chain of Responsibility pattern (FraudCheckHandler, BlockedAccountHandler, VelocityCheckHandler, SingleTransactionBoundsHandler, DailyLimitHandler, FraudCheckChainBuilder) enforcing Blocked -> Velocity -> Bounds -> Daily Limit while keeping existing domain tests green.`

### Engineering Critique & Issues Caught / Fixed
1. **Ordered Short-Circuit Semantics Bug in Early Test Fixture:** During RED-to-GREEN execution, a test case probing the `5,000.00 EGP` daily boundary with `0.10 EGP` failed Check #3 (`BELOW_MINIMUM_PAYMENT_AMOUNT < 5.00 EGP`) ahead of Check #4 (`DailyLimitHandler`). Instead of relaxing Check #3, we updated the boundary fixture to `5.00 + 4995.00 = 5000.00 EGP`.
2. **TypeScript `isolatedModules` (`TS1205`) Re-export Errors:** `tsc` failed on type re-exports (`export { FraudEvaluationDecision }`); switched all pure type exports to `export type { ... }`.
3. **DTO `@Min(1)` vs. Domain HTTP `422` Validation (`1030d3e`):** NestJS `ValidationPipe` intercepted negative/zero velocity values as HTTP `400` when `@Min(1)` was present; replaced with `@IsNumber()` so `FraudLimitsConfig.create()` rejects invalid/negative bounds consistently with HTTP `422 Unprocessable Entity`.
4. **Concurrency & Stale Config Race Conditions (`81a8e30`):** Copilot flagged two race conditions on PR #6: (a) non-atomic velocity read/count/insert/auto-block could bypass velocity limits or create duplicate blocks under parallel requests, and (b) reading all 7 `system_configs` keys and overwriting all 7 on partial updates could lose concurrent changes. Fixed by wrapping evaluations in `prisma.$transaction` with `SELECT pg_advisory_xact_lock(hashtext(customerId))` and making `updateLimitsAtomically` transactional, locked, and strictly partial.

---

## 4. Code "After" Refactoring (Commit `d7a6103`)

### Handler Contract & Concrete Handlers

```ts
// fraud-check-handler.ts
export interface FraudCheckHandler {
  setNext(handler: FraudCheckHandler): FraudCheckHandler;
  handle(context: FraudChainContext): FraudEvaluationDecision;
}

export abstract class BaseFraudCheckHandler implements FraudCheckHandler {
  private nextHandler: FraudCheckHandler | null = null;

  setNext(handler: FraudCheckHandler): FraudCheckHandler {
    this.nextHandler = handler;
    return handler;
  }

  abstract handle(context: FraudChainContext): FraudEvaluationDecision;

  protected passToNext(
    context: FraudChainContext,
    terminalDecision?: () => FraudEvaluationDecision,
  ): FraudEvaluationDecision {
    if (this.nextHandler) {
      return this.nextHandler.handle(context);
    }
    if (terminalDecision) {
      return terminalDecision();
    }
    return {
      allowed: true,
      shouldTriggerVelocityBlock: false,
      shouldRecordVelocityAttempt: !context.isIdempotentReplay,
    };
  }
}
```

```ts
// fraud-check-chain.builder.ts
export class FraudCheckChainBuilder {
  static buildDefaultChain(): FraudCheckHandler {
    return FraudCheckChainBuilder.buildCustomChain([
      new BlockedAccountHandler(),
      new VelocityCheckHandler(),
      new SingleTransactionBoundsHandler(),
      new DailyLimitHandler(),
    ]);
  }
}
```

### Refactored Engine Diff (`git diff a15e776 d7a6103`)

```diff
--- a/src/modules/fraud-checks/domain/fraud-evaluation.engine.ts
+++ b/src/modules/fraud-checks/domain/fraud-evaluation.engine.ts
 export class FraudEvaluationEngine {
+  private readonly headHandler: FraudCheckHandler;
+
+  constructor(headHandler: FraudCheckHandler = FraudCheckChainBuilder.buildDefaultChain()) {
+    this.headHandler = headHandler;
+  }
+
   evaluate(input: FraudEvaluationInput): FraudEvaluationDecision {
@@ -69,77 +69,18 @@ export class FraudEvaluationEngine {
-    // 1. Blocked User/Account check ...
-    // 2. Velocity check ...
-    // 3. Single-transaction min/max bounds check ...
-    // 4. Daily cumulative UTC limit check ...
+    const context: FraudChainContext = {
+      customerId,
+      userTier: input.userTier,
+      billAmount,
+      dailyUsedAmount,
+      activeBlock: input.activeBlock,
+      recentAttemptsInWindow: input.recentAttemptsInWindow,
+      isIdempotentReplay: Boolean(input.isIdempotentReplay),
+      rules: input.rules,
+      now,
+    };
+
+    return this.headHandler.handle(context);
   }
 }
```

---

## 5. Short-Circuit Chain & Architecture Diagram

```mermaid
flowchart LR
    Engine["FraudEvaluationEngine"] --> H1["1. BlockedAccountHandler"]
    H1 -- "effective block" --> R1["Reject: ACCOUNT_BLOCKED (no velocity write)"]
    H1 -- "pass" --> H2["2. VelocityCheckHandler"]
    H2 -- "attempts >= max & !replay" --> R2["Reject: VELOCITY_LIMIT_EXCEEDED (10m block)"]
    H2 -- "pass" --> H3["3. SingleTransactionBoundsHandler"]
    H3 -- "below min / above max" --> R3["Reject: MIN / MAX_PAYMENT_LIMIT"]
    H3 -- "pass" --> H4["4. DailyLimitHandler"]
    H4 -- "dailyUsed + bill > tierLimit" --> R4["Reject: DAILY_LIMIT_EXCEEDED"]
    H4 -- "within limit" --> OK["Allowed (remainingDailyLimit computed)"]
```

## 6. SOLID Benefits & Verification
- **Single Responsibility (SRP):** Each fraud check encapsulates only its own rule, error reason code, and side-effect hints (`shouldRecordVelocityAttempt`, `shouldTriggerVelocityBlock`).
- **Open/Closed (OCP) & Deterministic Ordering:** New risk checks (e.g., high-risk biller category limits or KYC freeze flags) can be inserted cleanly via `FraudCheckChainBuilder.buildCustomChain(...)` without modifying existing handlers.
- **Strict Test Verification:** All domain tests in `tests/unit/fraud-checks/fraud-domain.test.ts` remained green without weakening assertions between `a15e776` and `d7a6103`, achieving **100.00%** line/statement coverage and **95.71%** branch coverage on `src/modules/fraud-checks/domain/`.
