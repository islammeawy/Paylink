# PayLink — Discussion Revision Guide

## 1. What is PayLink

A **bill-payment and digital-wallet backend**. Customers top up a wallet, then pay electricity, water, internet and mobile top-up bills. The project also has a web UI in `./web` (React + Vite + Tailwind).

- **Stack:** NestJS + TypeScript, PostgreSQL 17 + Prisma, RabbitMQ, Docker Compose, GitHub Actions, Jest
- **Money:** `decimal.js`, `ROUND_HALF_UP`, no floats. A wallet balance comes from an append-only **double-entry ledger** (available + held).

| Biller | Service | Protocol |
| --- | --- | --- |
| ElectroCo | Electricity | REST/JSON (v1, and v2 with piasters + HMAC signing) |
| AquaCo | Water | SOAP/XML |
| TopUpNet | Mobile top-up | Async REST + webhook callbacks |
| NetCo | Internet | Batch CSV, settled by reconciliation |

---

## 2. Architecture

**Modular monolith + Hexagonal (Ports & Adapters) + Transactional outbox with RabbitMQ.**

### Modular monolith
8 NestJS modules: `accounts-wallet`, `biller-catalog`, `fees-commissions`, `fraud-checks`, `payment-processing`, `biller-integration`, `notifications`, `reconciliation`.
Each module owns its tables. Modules talk only through exported ports: `BILLER_CATALOG_SERVICE`, `FEE_CALCULATOR`, `FRAUD_CHECKER`, `WALLET_SERVICE`.

### Hexagonal layers inside each module

| Layer | Rule |
| --- | --- |
| `domain/` | Pure TypeScript. No NestJS, Prisma, HTTP or broker imports. |
| `application/` | Use cases and port interfaces. |
| `infrastructure/` | Implements ports with Prisma and RabbitMQ. |
| `api/` | Thin controllers and DTOs. |

`eslint.config.mjs` enforces this. A domain file that imports Nest or Prisma fails lint.

### Event-driven part (ADR-004)
State change + outbox row (one DB transaction) → publish to `paylink.events` (durable topic exchange) → Notifications and Reconciliation consume.

> **Why this architecture:** a modular monolith gives clean separation and team parallelism without microservice overhead. Hexagonal layering keeps domain logic easy to unit-test (87–100% domain coverage). The outbox means an event is never lost between the database and the broker.

---

## 3. Design patterns

| Pattern | Where | Why |
| --- | --- | --- |
| **Strategy** | `fees-commissions/domain/`: `FeeStrategy`, `FixedFeeStrategy`, `PercentageWithMinFeeStrategy`, `TieredFeeStrategy`, `FeeStrategyResolver` | Replaces an `if/else` on fee type. A new fee rule is a new class or DB config, with no edits to existing code (Open/Closed). |
| **Chain of Responsibility** | `fraud-checks/domain/`: `BlockedAccountHandler → VelocityCheckHandler → SingleTransactionBoundsHandler → DailyLimitHandler`, built by `FraudCheckChainBuilder` | Fixed order, short-circuit on first failure with a reason code. New rules slot in as new handlers. |
| **State** | `payment-processing/domain/`: `payment-state.pattern.ts`, `payment-state.enum.ts` | Only valid transitions are allowed. `Unknown` never jumps to `Refunded` automatically. |
| **Adapter** | `biller-integration/adapters/` | Each biller protocol (REST, SOAP, async, batch) sits behind one `BillerAdapterPort`. |
| **Factory** | `BillerAdapterFactory` | Creates the right adapter from `billerCode` and env config (e.g. ElectroCo v1 vs v2). |

**Before/after evidence (my part):**
- Chain of Responsibility: commit `a15e776` (procedural "before") → `d7a6103` (chain "after").
- Strategy: procedural calculator first, then the refactor. Docs are in `docs/patterns/`.
- TDD history on 3 features: `biller-catalog`, `fees-commissions`, `fraud-checks`.

---

## 4. Payment states (exactly 8)

`Initiated → FundsHeld → SentToBiller → Completed`

- `SentToBiller → Failed` (biller refused: funds released)
- `SentToBiller → Unknown` (timeout: funds stay held) → later `Completed` or `Failed`
- `Initiated → Rejected` (fraud check failed)
- `Completed → Refunded`

> **Key rule:** a payment in `Unknown` is **never refunded automatically**. Money returns only when the system is sure the biller did not receive it.

---

## 5. Likely questions

The form has two versions of each question. Both are covered.

### Q1. Design pattern: pick one, where is it, what problem, what is worse without it

**Answer with Chain of Responsibility**
- **Where:** `src/modules/fraud-checks/domain/`, classes `BlockedAccountHandler`, `VelocityCheckHandler`, `SingleTransactionBoundsHandler`, `DailyLimitHandler`, `FraudCheckChainBuilder`.
- **Problem:** a payment must pass four fraud rules in a strict order. The first failure rejects with a reason code.
- **Worse without it:** one big `if/else` function that is hard to test, where adding or reordering a rule risks breaking the others.
- **Evidence:** commits `a15e776` before and `d7a6103` after.

**Alternative: Strategy (fees)**, in `fees-commissions/domain/`. It avoids a `switch(strategyType)`. Each biller picks a fee strategy from the database with no code change.

**Alternative: State (payment states)**, in `payment-processing/domain/payment-state.pattern.ts`. Without it, any code could set any state and break the money rules.

### Q2. AquaCo refuses a payment (error code)

`Initiated → FundsHeld → SentToBiller → Failed`

1. Validate inquiry, inputs and fee, then run the fraud checks.
2. Acquire the idempotency key.
3. `wallet.hold()`: the total moves from available to held (`FundsHeld`).
4. The adapter calls AquaCo (`SentToBiller`).
5. The biller returns an error code, mapped to a **refused** outcome.
6. `wallet.release()` returns the held money to available through a balanced ledger journal.
7. State becomes `Failed` and a `payment.failed` event is published.

- **Money:** back in the customer's available balance, nothing lost.
- **Customer sees:** a failed payment with the reason, plus an SMS/push notification from the failed event.

### Q2 (other version). ElectroCo does not reply within 10 seconds

`Initiated → FundsHeld → SentToBiller → Unknown`

- The adapter times out at **10 s**. The outcome is `UNKNOWN`.
- **Money stays held.** No auto-refund, because the biller may have charged (double-credit risk).
- The retry worker queries the biller status at **1, 5 and 15 minutes** (persisted schedule). Status queries never resubmit the payment.
- Still unknown after the retries: nightly reconciliation or an admin resolves it.
- Confirmed → capture → `Completed`. Refused → release → `Failed`.
- The API returns **202** for Unknown.
- Other billers are not affected (outage isolation).

### Q3. SMS provider down, and the message broker

**Message broker**
- **Broker:** RabbitMQ, durable topic exchange `paylink.events`, durable queues.
- **Events:** payment completed, failed, rejected, unknown.
- **Receivers:** Notifications and Reconciliation.
- **Why not in the payment request:** a side effect must not slow down or break the payment.
- **Receiver crashes mid-way:** the consumer does `nack` with requeue. The outbox row stays `PENDING` until it is published. Processing is idempotent, so a replay sends no duplicate.

**SMS provider down**

Payment `Completed` → event to broker → notification worker → SMS fails → retry ×3 → `UNDELIVERED`

The payment stays `Completed`. The SMS is retried up to **3 attempts** (`NotificationRetryPolicy.MAX_ATTEMPTS = 3`), then marked `UNDELIVERED` in the notification log. This is Hard Case #5.

### Q4. Pipeline and deployment

**On every push or PR (main, develop)**
- Install, Prisma generate / validate / migrate
- ESLint with architecture boundaries
- Unit, integration and E2E tests, then coverage (uploaded as the `coverage-report` artifact)
- TypeScript build
- `docker compose config`, build the API and mock-biller images, start the full stack and wait for `/health`

**Extra on main**
`deploy-local` job on a self-hosted runner: `docker compose up -d --build`, then it polls `/health` (30 tries, 2 s apart).

**A teammate breaks one test**
That step fails, the workflow is red, and the PR should not be merged. The deploy job needs the test job to pass first (`needs: build-and-test`).

**Deploy starts but the app does not come up**
The health loop never succeeds, so it prints `docker compose logs app` and exits 1. The job goes red. The Compose healthchecks also mark the container unhealthy.

**Rollback**
1. `git log -n 5 --oneline`: find the last good commit.
2. `git checkout <sha>` then `docker compose up -d --build`. **Never** use `down -v` (it keeps the DB volume).
3. If a Prisma migration caused it: restore a snapshot or run a compensating SQL (the app runs `migrate deploy` on startup).
4. Verify `/health` and `docker compose ps`.
5. Revert the bad commit through a PR so GitHub and local stay in sync.

### Q5. AI answer you fixed / critiqued

**Best example (from `docs/prompt-log.md`): the 10-second timeout**

| | |
| --- | --- |
| What the AI suggested | On a 10 s biller timeout, release the held funds immediately and mark `TimedOut`. It also invented states `Pending`, `Processing`, `Success`. |
| What was wrong | The brief requires the exact 8 states. Auto-refund on timeout causes a double-credit if the slow biller later completes. The brief says Unknown is never refunded automatically. |
| How we found out | We checked the AI answer against the brief (Section 2.5 and the hard cases). |
| What we changed | Timeout → `Unknown`, funds stay held, 1/5/15-minute status retries, nightly reconciliation. |

**Other examples**
- **Float balance:** the AI proposed a mutable `FLOAT current_balance`. Rejected for `DECIMAL(18,4)` and a double-entry ledger.
- **NetCo:** the AI modeled it as a live service. Corrected to batch CSV reconciliation.
- **Copilot review:** two concurrency bugs in fraud checks, fixed with `pg_advisory_xact_lock` (atomic velocity check) and partial, transactional config updates.
- **Biller-catalog review:** Prisma unique errors mapped to 409, non-finite numbers rejected, reseed no longer reactivates disabled billers, `AdminRoleGuard` hardened.

**If the form asks about a pattern refactor**
> The AI's first refactor suggestions tend to be over-engineered. We kept the Strategy and Chain refactors small, kept `domain/` free of NestJS imports, and kept every existing test green without weakening any assertion.

---

## 6. The 8 hard cases

All are in `tests/e2e/wallet-financial-hard-cases.test.ts`.

| # | Case | Behaviour |
| --- | --- | --- |
| 1 | Duplicate idempotency key | Returns the first payment, no second charge |
| 2 | Biller timeout | Payment becomes Unknown, funds held |
| 3 | Biller refusal | Hold released, payment Failed |
| 4 | Concurrent holds | One succeeds, one gets insufficient funds |
| 5 | Notification provider failure | Isolated, payment still Completed |
| 6 | Duplicate callback | Ignored |
| 7 | Settlement mismatch | Reported by reconciliation |
| 8 | New biller | Added via factory and DB config, no changes elsewhere |

---

## 7. Rules and numbers to remember

**Fees**
- Electricity / Water: **2.50 EGP**
- Mobile top-up: **1.5%**, minimum **1 EGP**
- Internet: **2 EGP** up to 200, **4 EGP** above
- Agent commission: **40%** of the fee, only after success
- Promotion: zero fee inside a date window

**Fraud**
- Basic daily: **5,000**
- Verified daily: **30,000**
- Single payment: **5 to 10,000**
- Velocity: **more than 5 in 60 s** → **10 min** block
- Order: Blocked → Velocity → Bounds → Daily

**Reliability**
- Biller timeout: **10 s**
- Unknown retries: **1, 5, 15 min**
- Notification attempts: **3**
- Inquiry expiry: **15 min**

**Quality**
- Last full run: **51 suites, 220 tests**
- Global lines: about **79%**
- Domain coverage: **87–100%**
- About **36** REST routes

---

## 8. Web UI (what I added)

- **Auth:** customer sign in / register, admin login (`admin` / `admin`).
- **Wallet:** balance, held balance, KYC (Basic → Verified), top-up.
- **Bills:** 3-step flow (details → `POST /api/v1/inquiries` → `POST /api/v1/payments` with an idempotency key), receipts, ledger tab, alerts.
- **Refunds:** the customer requests, the admin approves, and the wallet is credited through a balanced ledger journal. Status shows as Pending / Refunded / Rejected.
- **Admin console:** fees, promotions, fraud limits and blocks, biller on/off, resolve Unknown, settlement import, refund decisions.
- Light and dark mode.

> **"Held for pending bills" means:** when a payment starts, the amount moves from available to held. If the biller confirms, it is captured. If the result is Unknown, it stays held until resolved.

---

## 9. Honest limitations (say these before they ask)

- **Auth:** admin auth is a temporary placeholder (header or hard-coded login). Real JWT auth is not implemented.
- **Top-up limit:** the daily top-up limit is enforced only in the UI (localStorage). Daily *payment* limits are enforced by the backend fraud chain.
- **SMS:** notifications use a console provider, not a real SMS gateway.
- **Deploy:** local Docker Compose on a self-hosted runner, not cloud.
- **Load test:** the 100 payments/sec script exists (`npm run perf:payments`) but I did not run it, so there are no results to claim.

---

## 10. Demo script

1. `docker compose up -d db rabbitmq electroco aquaco topupnet`
2. `npm run dev` and `npm --prefix web run dev`
3. Register a customer and top up.
4. Pay a bill, open the receipt, request a refund.
5. Log in as admin, approve the refund, show the credit in the Ledger tab.
6. Open `http://localhost:3000/api/docs` (Swagger).

---

## 11. Final checklist

- [ ] I can name all 5 design patterns and where each lives
- [ ] I can explain Hexagonal + modular monolith + outbox in one minute
- [ ] I can walk through a biller refusal (states and money)
- [ ] I can explain why Unknown is never auto-refunded
- [ ] I can explain what happens when SMS is down (3 attempts, UNDELIVERED)
- [ ] I can explain CI on every push and the extra deploy on main
- [ ] I can describe the rollback steps
- [ ] I have one AI-mistake story ready (the 10 s timeout)
- [ ] I know the limitations and will say them first
