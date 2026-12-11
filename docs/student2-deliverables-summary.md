# PayLink Student 2 Deliverables Summary (Phase 2 Reference Sheet)

- **Role:** Student 2 — Business Rules & Configuration Owner
- **Owned Modules:**
  - **Module A — Biller Catalog:** `src/modules/biller-catalog/`
  - **Module B — Fees & Commissions:** `src/modules/fees-commissions/` (Strategy Pattern)
  - **Module C — Fraud Checks:** `src/modules/fraud-checks/` (Chain of Responsibility Pattern)
- **Owned Prisma Tables (Rule 4 Strictly Enforced):**
  - `billers`, `biller_services`, `fee_configurations`, `promotions`, `system_configs`, `fraud_blocks`, `velocity_attempts`
- **Seed Commands (`package.json`):**
  - `npm run seed:catalog`
  - `npm run seed:fees`
  - `npm run seed:fraud`

---

## 1. Complete TDD & Engineering Commit History (Modules A, B, C)

### Stage 0 — Shared Foundations (`chore/shared-foundation`, PR #2 `d815848`)
- `11e369c` — `chore: add Student 2 shared foundation, Money VO, Prisma models, ports, and baseline migration (assisted by Antigravity)`
  - Added exact-decimal `Money` VO (`decimal.js`, `ROUND_HALF_UP`), pure TS `DomainError` hierarchy + `DomainExceptionFilter`, shared `AUDIT_LOGGER_PORT` + `ConsoleAuditLogger`, Swagger + `ValidationPipe`, 70% Jest domain threshold, Student 2 Prisma models (`20261211132950_init_student2_models`), and synchronized `er-diagram.mmd`, `class-diagram.mmd`, and `sequence-payment.mmd`.

### Feature 1 — Biller Catalog (`feature/biller-catalog`, PR #4 `c899784`) — Strict TDD Feature #1
1. `51c74aa` **(RED):** `test(biller-catalog): add failing domain unit tests for catalog and input validation`
2. `05ed037` **(GREEN):** `feat(biller-catalog): implement biller catalog domain rules and input validator`
3. `4275bb3` **(REFACTOR + App):** `feat(biller-catalog): add application use cases and BillerCatalogService`
4. `d701106` **(Infra + Seed + REST API + E2E):** `feat(biller-catalog): add Prisma repository, seed, REST OpenAPI controllers, and integration/E2E tests (assisted by Antigravity)`
5. `49e319f` **(Copilot PR Review Fixes):** `fix(biller-catalog): address PR review findings (P2002 conflicts, non-finite numbers, seed idempotency, guard hardening)`

### Feature 2 — Fees & Commissions (`feature/fees-and-commissions`, PR #5 `c62ae60`) — Strict TDD Feature #2 + Strategy Refactoring
1. `d972dcd` **(RED):** `test(fees-commissions): add failing domain unit tests for fees, promotions, and commissions`
2. `7e08029` **(GREEN — "Before" Snapshot):** `feat(fees-commissions): implement initial procedural fee calculator before Strategy refactoring`
3. `baa74a5` **(REFACTOR — "After" Strategy Pattern):** `refactor(fees-commissions): refactor fee calculation into Strategy pattern`
4. `a83c4dc` **(Infra + Seed + REST API + E2E):** `feat(fees-commissions): add Prisma repository, runtime admin API, and integration/E2E tests`

### Feature 3 — Fraud Checks (`feature/fraud-checks` PR #6 `73dab17` & `fix/fraud-concurrency` PR #7 `342ae57`) — Strict TDD Feature #3 + Chain of Responsibility Refactoring
1. `b2beec7` **(RED):** `test(fraud-checks): add failing domain unit tests for fraud check rules and ordering`
2. `a15e776` **(GREEN — "Before" Snapshot):** `feat(fraud-checks): implement initial procedural fraud checker before Chain of Responsibility refactoring`
3. `d7a6103` **(REFACTOR — "After" Chain of Responsibility Pattern):** `refactor(fraud-checks): refactor fraud evaluation into Chain of Responsibility pattern`
4. `1030d3e` **(Infra + Seed + REST API + E2E):** `feat(fraud-checks): add Prisma repository, runtime admin API, and integration/E2E tests`
5. `81a8e30` **(Copilot Concurrency Review Fixes):** `fix(fraud-checks): make velocity check atomic and prevent stale config overwrites`

---

## 2. Verification & Coverage Breakdown

Verified on `docs/student2-patterns-and-report` (`develop` `342ae57` + final `AdminRoleGuard` cleanup) with PostgreSQL 17 (`paylink-db`):

- `npm run lint` (`eslint .`): **0 errors** (hexagonal layer & module boundary checks green)
- `npm run test:unit`: **14 suites passed, 81 tests passed**
- `RUN_DB_INTEGRATION=true npm run test:integration`: **4 suites passed, 16 tests passed** (`5` always-on DI/config assertions + `11` DB-gated tests when `RUN_DB_INTEGRATION=true`)
- `npm run test:e2e`: **4 suites passed, 13 tests passed**
- `npm run build` (`tsc`): **0 errors**
- `RUN_DB_INTEGRATION=true npm run test:cov` (Full CI Suite — **22 suites passed, 110 tests passed**; running `npm run test:cov` locally without `RUN_DB_INTEGRATION=true` runs **99** tests):

| Scope | % Stmts | % Branch | % Funcs | % Lines | Status vs >= 70% Gate |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **All Files (Repo Total)** | **93.34%** | **82.64%** | **94.07%** | **93.07%** | Exceeds target |
| `src/modules/biller-catalog/domain` | **88.69%** | 82.43% | 90.69% | **88.69%** | Passes (>= 70%) |
| `src/modules/biller-catalog/application` | 97.95% | 88.57% | 100.00% | 97.87% | — |
| `src/modules/biller-catalog/infrastructure` | 83.60% | 68.18% | 88.23% | 82.75% | — |
| `src/modules/biller-catalog/api` | 98.64% | 71.05% | 91.66% | 98.57% | — |
| `src/modules/fees-commissions/domain` | **93.46%** | 87.80% | 100.00% | **93.46%** | Passes (>= 70%) |
| `src/modules/fees-commissions/application` | 98.21% | 95.91% | 100.00% | 98.11% | — |
| `src/modules/fees-commissions/infrastructure` | 76.81% | 56.52% | 80.95% | 76.11% | — |
| `src/modules/fees-commissions/api` | 100.00% | 81.25% | 100.00% | 100.00% | — |
| `src/modules/fraud-checks/domain` | **100.00%** | 95.71% | 100.00% | **100.00%** | Passes (>= 70%) |
| `src/modules/fraud-checks/application` | 90.00% | 83.78% | 100.00% | 89.74% | — |
| `src/modules/fraud-checks/infrastructure` | 81.17% | 50.00% | 86.20% | 80.24% | — |
| `src/modules/fraud-checks/api` | 100.00% | 75.00% | 100.00% | 100.00% | — |
| `src/shared/security` (`AdminRoleGuard`) | 100.00% | 100.00% | 100.00% | 100.00% | Passes (>= 70%) |
| `src/shared/money` & `src/shared/errors` | 100.00% | 96.55%+ | 100.00% | 100.00% | Passes (>= 70%) |

---

## 3. Exported Public Ports for Students 3 & 4 (NestJS DI Contracts)

Import Student 2 modules in your NestJS feature modules (already registered globally/in `AppModule`), and `@Inject(TOKEN)` using these exact exported port symbols:

### A. `BILLER_CATALOG_SERVICE` (`src/modules/biller-catalog/application/biller-catalog.port.ts`)
Used by **Students 3 & 4**:
```ts
export interface BillerCatalogService {
  listActiveBillers(): Promise<BillerSummaryDto[]>;
  getServiceConfig(serviceId: string): Promise<BillerServiceConfigDto>;
  getServiceConfigByCode(billerCode: string, serviceCode: string): Promise<BillerServiceConfigDto>;
  validatePaymentInput(command: ValidatePaymentInputCommand): Promise<PaymentInputValidationResult>;
}
```
- **Throws:** `NotFoundError` (`404`) when biller/service ID or code does not exist; `ServiceUnavailableError` (`503`) when disabled; `ValidationError` (`422`) when inputs or amount violate service rules.

### B. `FEE_CALCULATOR` (`src/modules/fees-commissions/application/fee-calculator.port.ts`)
Used by **Student 3**:
```ts
export interface FeeCalculator {
  calculateFee(command: CalculateFeeCommand): Promise<FeeCalculationResult>;
  calculateAgentCommission(command: CalculateCommissionCommand): Promise<AgentCommissionResult>;
}
```
- **Defaults:** Electricity/Water `2.50 EGP`, Mobile Top-Up `1.5%` (`ROUND_HALF_UP`, min `1.00 EGP`), Internet `2.00 EGP` `<= 200.00 EGP` else `4.00 EGP`; active inclusive UTC biller promotions waive fee to `0.00 EGP`; retail agent commission is `40%` (`ROUND_HALF_UP`) of charged fee.

### C. `FRAUD_CHECKER` (`src/modules/fraud-checks/application/fraud-checker.port.ts`)
Used by **Student 3**:
```ts
export interface FraudChecker {
  evaluate(context: FraudEvaluationContext): Promise<FraudCheckResult>;
  isAccountBlocked(customerId: string, now?: Date): Promise<AccountBlockStatus>;
}
```
- **Context-Passed Data (Rule 4 Compliant):** Caller passes `userTier` (`"BASIC" | "VERIFIED"`) and `dailyUsedAmount` (UTC calendar-day sum of `Completed` + in-flight payments excluding fees) so `fraud-checks` never queries `users` or `payments`.
- **Canonical Chain Order:** `BlockedAccount` -> `VelocityCheck` -> `SingleTransactionBounds` -> `DailyLimit`, executed inside a transaction guarded by `pg_advisory_xact_lock(hashtext(customerId))`.

### D. Shared Audit Port (`AUDIT_LOGGER_PORT` in `src/shared/audit/audit-logger.port.ts`)
Currently bound to `ConsoleAuditLogger` in Student 2 modules (ready to swap cleanly once Students 1 & 4 add the shared `audit_logs` Prisma adapter).

---

## 4. REST Endpoint & OpenAPI Inventory (`/api/docs`)

Swagger documentation is mounted at `GET /api/docs`. Admin endpoints are protected by `AdminRoleGuard` (`request.user?.role === 'ADMIN'`, with `x-user-role: ADMIN` header fallback strictly outside `NODE_ENV === 'production'`).

### Customer Endpoints (Biller Catalog)
| Method | Path | Controller | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/billers` | `BillerCatalogController` | List active billers and active services |
| `GET` | `/api/v1/billers/:code/services/:serviceCode` | `BillerCatalogController` | Get active service metadata, bounds, and input schema (`404`/`503`) |
| `POST` | `/api/v1/billers/services/:serviceId/validate` | `BillerCatalogController` | Validate customer inquiry/payment fields and amount bounds (`200`/`422`/`503`) |

### Admin & Support Configuration Endpoints
| Module | Method | Path | Controller | Description |
| :--- | :--- | :--- | :--- | :--- |
| **Biller Catalog** | `POST` | `/api/v1/admin/billers` | `AdminBillerCatalogController` | Create a new biller (`409` on duplicate code) |
| **Biller Catalog** | `PATCH` | `/api/v1/admin/billers/:id` | `AdminBillerCatalogController` | Update biller metadata (`404` if missing) |
| **Biller Catalog** | `PATCH` | `/api/v1/admin/billers/:id/status` | `AdminBillerCatalogController` | Enable or disable a biller (`isActive`) |
| **Biller Catalog** | `POST` | `/api/v1/admin/billers/:billerId/services` | `AdminBillerCatalogController` | Add a configured service to a biller (`404`/`409`/`422`) |
| **Biller Catalog** | `PATCH` | `/api/v1/admin/services/:id` | `AdminBillerCatalogController` | Update service name, category, bounds, input fields, or status |
| **Fees & Commissions** | `GET` | `/api/v1/admin/fees` | `AdminFeesCommissionsController` | List all active service fee configurations |
| **Fees & Commissions** | `PUT` | `/api/v1/admin/fees/:serviceId` | `AdminFeesCommissionsController` | Replace active fee strategy/parameters atomically (`422` on negative fees) |
| **Fees & Commissions** | `GET` | `/api/v1/admin/promotions` | `AdminFeesCommissionsController` | List configured biller zero-fee promotions |
| **Fees & Commissions** | `PUT` | `/api/v1/admin/promotions` | `AdminFeesCommissionsController` | Create/update zero-fee UTC promotion (`422` invalid dates, `409` overlap) |
| **Fraud Checks** | `GET` | `/api/v1/admin/fraud/limits` | `AdminFraudChecksController` | Read active runtime daily, single-payment, and velocity thresholds |
| **Fraud Checks** | `PUT` | `/api/v1/admin/fraud/limits` | `AdminFraudChecksController` | Partially and atomically update fraud limits (`422` on negative/zero/inverted bounds) |
| **Fraud Checks** | `GET` | `/api/v1/admin/fraud/blocks` | `AdminFraudChecksController` | List customer fraud blocks (optional `?customerId=...&activeOnly=true`) |
| **Fraud Checks** | `POST` | `/api/v1/admin/fraud/blocks` | `AdminFraudChecksController` | Manually block a customer account (`201`) |
| **Fraud Checks** | `DELETE` | `/api/v1/admin/fraud/blocks/:id` | `AdminFraudChecksController` | Deactivate/unblock an existing customer block (`200`/`404`) |

---

## 5. Pattern Documentation References (For 5-Pattern Team Catalogue)
1. **Strategy Pattern (Fees & Commissions):** [docs/patterns/strategy-fees-commissions.md](./patterns/strategy-fees-commissions.md) (`7e08029` -> `baa74a5`)
2. **Chain of Responsibility (Fraud Checks):** [docs/patterns/chain-of-responsibility-fraud-checks.md](./patterns/chain-of-responsibility-fraud-checks.md) (`a15e776` -> `d7a6103`)
