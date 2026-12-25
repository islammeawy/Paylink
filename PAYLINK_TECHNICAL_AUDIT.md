# PayLink Technical Audit

**Audit scope:** repository source, tests, migrations, documentation, Docker/CI configuration, and available Git history.  
**Audit mode:** read-only source audit. No project source/configuration files were modified.  
**Repository revision audited:** `develop` at `9398f8c`.  
**Important attribution note:** the repository context describes a “Student 1 — Wallet & Financial Integrity” role, but Git history is the only reliable authorship evidence available here. The main wallet/reconciliation implementation commit (`5697995`) is authored by **Islam**; later repository commits are also authored by `Ansary-33`. Personal CV claims therefore require confirmation of the user’s Git identity and assignment mapping.

## 1. Executive Summary

PayLink is a NestJS modular monolith for bill inquiries, wallet-backed bill payments, provider adapters, reconciliation, notifications, fees, fraud checks, and admin operations. The strongest implemented engineering area is the financial core: PostgreSQL/Prisma models use fixed-precision `DECIMAL(18,4)`, balances are derived from append-only ledger entries, journals are checked for equal debits and credits, and wallet mutations use PostgreSQL transactions plus `SELECT ... FOR UPDATE`.

The payment pipeline also contains real idempotency, payment-state transitions, hold/capture/release flows, persisted retry schedules, a transactional outbox, RabbitMQ consumers, and settlement-file matching. These are source-backed implementations rather than dependency-only claims.

The main limitations are equally important: production authentication/JWT/password credentials are absent, admin authorization has a non-production header fallback, provider adapters are largely test/mock integrations, callback authentication is weak or absent, reconciliation is manually imported rather than scheduled, external notification delivery is console-only, and the repository does not provide evidence of a production deployment. Several apparent requirements are documented more ambitiously than they are implemented.

## 2. Verified Technology Stack

| Area | Verified technology/evidence |
|---|---|
| Backend | Node.js/TypeScript, NestJS 11, Express platform (`package.json`, `src/app.module.ts`) |
| Persistence | PostgreSQL, Prisma ORM 6; schema at `src/infrastructure/database/prisma/schema.prisma` |
| Monetary arithmetic | `decimal.js` value object and PostgreSQL `DECIMAL(18,4)` (`src/shared/money/money.ts`, Prisma schema) |
| Messaging | RabbitMQ via `amqplib`; in-memory broker fallback (`src/infrastructure/messaging/`) |
| API | REST controllers under `/api/v1`; Swagger at `/api/docs` (`src/app.ts`) |
| Validation | Nest `ValidationPipe` with whitelist, transform, and forbid-non-whitelisted properties (`src/app.ts`) |
| Testing | Jest, ts-jest, Supertest; unit/integration/E2E test directories (`package.json`, `config/jest.config.ts`) |
| Delivery | Docker multi-stage image, Docker Compose, GitHub Actions CI (`Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`) |
| Frontend | React/Vite web client exists under `web/`; this audit focuses on backend correctness |

Not verified or not present in the dependency/source audit: MongoDB, Redis, JWT library, bcrypt/Argon2, Passport, rate-limiting middleware, production metrics/tracing, and real SMS/push providers.

## 3. System Features — Implemented vs Planned

| Feature | Status | Evidence (file path) | Technical explanation | Quality/limitations |
|---|---|---|---|---|
| Modular NestJS application | Fully implemented | `src/app.module.ts`, `src/modules/*` | Modules separate accounts/wallet, catalog, fees, fraud, payments, notifications, and reconciliation. | Good modular monolith structure; module boundaries are conventional rather than independently deployable services. |
| Account registration and wallet creation | Fully implemented | `src/modules/accounts-wallet/application/wallet.service.ts`, `src/modules/accounts-wallet/infrastructure/prisma-wallet.repository.ts` | Registration validates domain construction, checks phone uniqueness, and creates a user and wallet in one Prisma transaction. | No password/credential model and no authenticated customer identity. |
| Fixed-precision money | Fully implemented | `src/shared/money/money.ts`, `src/infrastructure/database/prisma/schema.prisma` | Immutable `Money` uses `decimal.js`; database monetary columns use `DECIMAL(18,4)`. | Good precision discipline; currency is effectively hard-coded to EGP in balance mapping. |
| Append-only double-entry ledger | Fully implemented | `src/modules/accounts-wallet/domain/ledger.entity.ts`, wallet repository, wallet migration SQL | `LedgerJournal.balanced()` rejects unbalanced journals; DB triggers enforce balance and immutability. | Ledger correctness is strong for covered operations; broader invariants still depend on journal construction. |
| Top-up, hold, capture, release | Fully implemented | `src/modules/accounts-wallet/application/wallet.service.ts`, `src/modules/accounts-wallet/infrastructure/prisma-wallet.repository.ts` | Domain creates journals; repository locks wallets, checks available/held balances, posts entries, audits, and returns derived balances. | Top-up is a simulated/internal operation; no real card/agent settlement. |
| Wallet concurrency protection | Fully implemented | `src/modules/accounts-wallet/infrastructure/prisma-wallet.repository.ts`, `tests/integration/accounts-wallet/wallet-integrity.integration.test.ts` | Wallet rows are locked using `FOR UPDATE` inside Prisma transactions. | Tests cover a concurrent hold scenario; broader stress/concurrency testing is not evidenced. |
| Payment idempotency | Fully implemented | `src/modules/payment-processing/application/payment.service.ts`, payment repository, Prisma schema | `(customerId, idempotencyKey)` is unique; request hash conflicts, replay responses, and PROCESSING conflicts are handled. | Idempotency is strongest around payment creation; wallet operation idempotency by payment ID is not uniformly demonstrated. |
| Payment state machine | Fully implemented | `src/modules/payment-processing/domain/payment-state.ts`, `payment-state.pattern.ts`, migration SQL | Application and database transition rules record state history and reject invalid transitions. | External side effects still require operational recovery semantics. |
| Provider adapter abstraction | Fully implemented | `src/modules/biller-integration/ports/biller-adapter.port.ts`, `factory/biller-adapter.factory.ts` | Common inquiry/pay/status/callback port with provider-specific adapters. | Adapter existence does not equal production provider integration. |
| ElectroCo REST/HMAC adapter | Partially implemented | `src/modules/biller-integration/adapters/electroco.adapter.ts` | JSON REST calls and HMAC-SHA256 request signatures are generated for supported paths. | Uses configured secret but no inbound callback signature verification is evidenced; mock biller is used in Compose. |
| AquaCo SOAP/XML adapter | Partially implemented | `src/modules/biller-integration/adapters/aquaco.adapter.ts` | Sends XML over HTTP, escapes values, parses selected tags, and handles provider status. | This is lightweight XML-over-HTTP parsing, not a full SOAP client/WSDL contract; no signature/authentication or robust XML parser is shown. |
| TopUpNet callback flow | Partially implemented | `src/modules/biller-integration/adapters/topupnet.adapter.ts`, `src/modules/payment-processing/application/payment.service.ts`, payment repository | Callback payloads are hashed, duplicate callback keys are detected in memory and persisted at the payment layer, then unknown payments can be resolved. | Adapter-local `Set` is process-local; callback authenticity/signature verification is not shown. |
| NetCo provider | Mocked | `src/modules/biller-integration/adapters/netco.adapter.ts`, `tests/unit/biller-integration/netco-adapter.test.ts` | Adapter returns simulated outcomes. | Not a real CSV provider integration; reconciliation separately imports CSV settlement files. |
| Reconciliation matching | Fully implemented | `src/modules/reconciliation/domain/settlement-matcher.ts`, `application/reconciliation.service.ts` | Matches biller reference, amount, and normalized status; classifies matched, biller-only, PayLink-only, amount mismatch, and status mismatch. | Matching is record-by-record and file-driven; no scheduled nightly job is evidenced. |
| Settlement import persistence | Fully implemented | `src/modules/reconciliation/infrastructure/prisma-reconciliation.repository.ts`, Prisma schema | Hashes/imports files transactionally, persists records, updates counts, and rejects duplicate `(billerCode,date,fileHash)` imports. | Malformed CSV/invalid amount handling is limited; a file can be marked completed after simplistic parsing. |
| Reconciliation event deduplication | Fully implemented | `src/modules/reconciliation/infrastructure/prisma-reconciliation.repository.ts`, `broker-reconciliation-consumer.ts` | Observed event IDs are persisted via unique system-config keys to survive process restarts. | Using `system_configs` as an event-dedup store is pragmatic but not a dedicated event-consumer table. |
| Notifications and retries | Partially implemented | `src/modules/notifications/application/notification.worker.ts`, retry policy, `console-notification-delivery.ts` | Outbox/broker events create notifications and retry delivery up to a bounded count. | Delivery is console logging, not SMS/push/email integration. |
| RabbitMQ event transport | Fully implemented | `src/infrastructure/messaging/rabbitmq-message-broker.ts`, `messaging.module.ts` | Durable topic exchange/queues, persistent messages, ACK/NACK and requeue behavior. | No dead-letter exchange/backoff policy is shown; in-memory fallback is process-local. |
| Admin RBAC | Partially implemented | `src/shared/security/admin-role.guard.ts`, admin controllers | Admin routes use a guard checking `request.user.role` or non-production `x-user-role`. | No JWT guard populates `request.user`; production authentication is explicitly TODO. |
| Input validation | Fully implemented | `src/app.ts`, module DTOs | Global whitelist/forbid/transform and DTO validators protect request shape. | Domain validation is stronger than API identity/security; CSV validation is comparatively weak. |
| JWT/password authentication | Not implemented | Repository-wide search; `package.json`; `src/shared/security/admin-role.guard.ts` TODO | No JWT/password hashing/auth module is present. | Major production/security gap. |
| Redis caching | Not implemented | `package.json`, source tree | No Redis client/cache module or invalidation path exists. | Do not claim Redis caching. |
| Rate limiting | Not implemented | `package.json`, source tree | No throttler/rate-limit middleware is present. | Fraud velocity checks are business rules, not HTTP rate limiting. |
| Automated deployment | Partially implemented | `.github/workflows/ci.yml`, `docker-compose.yml` | CI builds/tests/images and a main-branch self-hosted job starts Compose and checks health. | This is local/self-hosted Compose deployment, not evidence of cloud production deployment, rollback, or secret management. |

## 4. Wallet & Financial Integrity Deep Dive

### 4.1 Model and balance representation

`User` has one optional `Wallet`; `Wallet.userId` is unique. Wallet balances are not mutable columns. `LedgerEntry` records amount, direction, account type, wallet, and transaction; the repository derives available and held balances by summing `CUSTOMER_AVAILABLE` and `CUSTOMER_HELD` entries (`src/modules/accounts-wallet/infrastructure/prisma-wallet.repository.ts`, `calculateBalance`, `calculateBalanceTx`, `sumBalance`). The migration also exposes a `wallet_balances` view and uses `DECIMAL(18,4)` columns.

This is a strong auditability choice: history and current balances share one source of financial truth. The implementation detects negative derived available/held balances and raises a domain validation error.

### 4.2 Journal integrity and immutability

`LedgerJournal.balanced()` verifies total debits equal total credits before persistence (`src/modules/accounts-wallet/domain/ledger.entity.ts`). The migration defines deferrable constraint triggers for balanced journals and triggers preventing mutation of ledger transactions, ledger entries, audit logs, and payment state history (`src/infrastructure/database/prisma/migrations/20261212160000_wallet_financial_integrity_foundation/migration.sql`). Financial corrections therefore need compensating journals, consistent with `docs/adr/ADR-003-idempotency-and-ledger-concurrency.md`.

### 4.3 Atomic operations and race handling

`postLockedJournal()` runs in a Prisma transaction, locks the wallet row with `SELECT ... FOR UPDATE`, checks the current derived balance, posts the journal, writes an audit log, and recalculates the result. `capture()` locks both customer and optional agent wallets before checking held funds and posting the journal. The integration test explicitly runs two concurrent holds and expects exactly one success, plus a rollback test.

This is evidence of database-level serialization, not merely an application mutex. Remaining risks include:

- The service first reads a balance outside the write transaction in some application methods; the repository rechecks under lock, which is the important protection, but the extra read can be stale.
- Journal semantic validation is operation-specific and not a general ledger-accounting engine. The database validates balance, not that every business journal has the intended accounts.
- There is no demonstrated idempotency key on every wallet mutation. Replaying a top-up or hold with a new reference could create a second valid journal.
- Agent/customer locking order is customer first then agent. Cross-wallet operations in the opposite order could theoretically deadlock if added elsewhere.

### 4.4 Refund lifecycle

Refund requests are unique per payment and transition from `REQUESTED` to `APPROVED` or `REJECTED` in transactions. Approval locks the target wallet and posts a balanced refund journal, with audit records. This is a real workflow, but the target wallet is found by `refund.requestedBy`; the code should be defended in interview discussion because the requestor identifier must always represent the customer user ID, not an arbitrary actor value.

## 5. Reconciliation Deep Dive

`ReconciliationServiceImpl.importSettlement()` accepts structured records or parses a CSV file. It looks up each payment through the public `PaymentService` contract, delegates comparison to `SettlementMatcher`, and resolves `UNKNOWN` payments only when the settlement provides definitive confirmation or refusal-like evidence. It explicitly avoids treating absence of evidence as an automatic refund.

`PrismaReconciliationRepository.importFile()` persists the settlement file and all records in one transaction, computes counts, marks the file completed, and translates a unique-key violation into `SETTLEMENT_FILE_DUPLICATE`. The schema stores file hashes and unique settlement references per file. `BrokerReconciliationConsumer` and `recordObservedEvent()` provide event-driven lifecycle observation with persisted event-ID deduplication.

What is not evidenced:

- No cron/scheduler/nightly trigger invokes settlement import automatically; the API endpoint is manually called (`src/modules/reconciliation/api/reconciliation.controller.ts`).
- No provider file download, secure upload handling, CSV schema/version enforcement, or quarantine workflow is shown.
- Duplicate settlement rows across different files are not globally unique; only `(settlementFileId,billerReference)` is unique.
- Reconciliation persistence and payment resolution are not one single cross-module database transaction. A payment may be resolved before the file write succeeds, so retry behavior should be considered carefully.

## 6. Architecture & Design Patterns

### Verified patterns

1. **Modular monolith:** feature modules are registered in `src/app.module.ts`.
2. **Ports and adapters / dependency inversion:** application services inject repository/service ports; Prisma and provider adapters implement infrastructure ports.
3. **Repository pattern:** Prisma repositories isolate database access from application services.
4. **Strategy pattern:** fee strategies such as `fixed-fee.strategy.ts`, `percentage-with-min-fee.strategy.ts`, and `tiered-fee.strategy.ts` implement a common fee strategy contract.
5. **Chain of responsibility:** fraud handlers are composed by `fraud-check-chain.builder.ts`.
6. **State pattern:** payment transitions are represented by state classes/rules under `payment-processing/domain` and persisted in payment history.
7. **Transactional outbox:** payment writes create outbox events in the same Prisma transaction; notification polling provides a durable fallback.
8. **Adapter/factory:** biller-specific protocols are selected through `biller-adapter.factory.ts`.

### Maintainability assessment

The module/application/domain/infrastructure split is clear and testable. Interfaces make repository and broker implementations replaceable. The main maintainability concerns are large orchestration services, some process-local state (`TopUpNetAdapter.callbackKeys`), use of `system_configs` for event deduplication, and security behavior that changes by `NODE_ENV`.

## 7. Payment Provider Integrations

| Provider | Evidence and status | Audit result |
|---|---|---|
| ElectroCo | `electroco.adapter.ts`, `mock-billers/server.cjs` | Partially implemented REST adapter. Generates HMAC-SHA256 signatures for outgoing payment/status requests and uses the common 10-second timeout. No verified inbound signature validation; Compose points to a mock service. |
| AquaCo | `aquaco.adapter.ts`, mock biller | Partially implemented XML-over-HTTP adapter. Builds escaped XML and extracts tags with regex. No full SOAP client, WSDL validation, provider authentication, or robust namespace-aware parser is evidenced. |
| TopUpNet | `topupnet.adapter.ts`, payment callback controller/service/repository | Partially implemented asynchronous callback flow with hash-based duplicate key handling and persisted callback claiming. Callback sender authentication/signature verification is not shown; adapter duplicate tracking is process-local. |
| NetCo | `netco.adapter.ts`, `netco-adapter.test.ts` | Mocked. It returns simulated outcomes and does not implement a real provider protocol. CSV settlement import belongs to reconciliation, not this adapter. |

Common HTTP behavior is implemented by `HttpBillerAdapter`: 10-second `AbortController` timeout, conversion of timeout/network/non-2xx responses to domain service errors, and JSON response parsing. Retry is handled for unknown payment status queries by persisted retry attempts; payment resubmission is explicitly not performed by the retry worker.

## 8. Testing & Quality Assessment

### Observed test result

Executed safely:

```text
npm run test:unit -- --silent
36 test suites passed
165 tests passed
```

`npm run lint -- --quiet` also completed successfully. No coverage percentage is claimed because coverage was not executed in this audit.

### Test strengths

- Wallet domain/service tests cover validation, operations, and insufficient funds (`tests/unit/accounts-wallet/`).
- Integration tests cover concurrent holds, rollback, and ledger behavior (`tests/integration/accounts-wallet/wallet-integrity.integration.test.ts`).
- Reconciliation tests cover CSV parsing, matching, and UNKNOWN resolution (`tests/unit/reconciliation/`).
- Payment tests cover idempotency, states, retry schedules, controller security, and service behavior.
- Broker and notification tests use injected fakes/mocks, keeping unit tests deterministic.

### Test gaps

- Integration/E2E/coverage results were not verified in this audit; the configured suite requires PostgreSQL for database tests.
- No demonstrated high-contention tests for capture/release across two wallets or deadlock behavior.
- No tests proving authenticated JWT claims, because JWT authentication is not implemented.
- Provider tests focus on mocks/adapters, not contract tests against real third-party systems.
- CSV tests do not establish robust malformed-row, duplicate-row, locale/precision, huge-file, or encoding behavior.
- No production notification delivery tests exist because delivery is console-based.

## 9. DevOps & Deployment Assessment

`Dockerfile` uses Node 22 Alpine, a build stage, Prisma generation, and a production stage with dev dependencies omitted. `docker-compose.yml` provisions the API, PostgreSQL 17, RabbitMQ, and three mock biller services, with health checks and migration deployment on app start.

The GitHub Actions workflow runs Prisma generation/validation, migrations, lint, unit/integration/E2E tests, coverage artifact upload, build, Compose validation, Docker image builds, Compose startup, and health checking. A main-branch self-hosted job starts the Compose stack.

This demonstrates a credible containerized development/CI workflow. It does **not** prove production readiness: Compose contains development credentials, no cloud deployment target is present, no external secret manager is configured, health checks are basic HTTP/process checks, logs are mostly console logs, and no metrics/traces/alerting or rollback execution is evidenced.

## 10. Individual Contribution Analysis

| Area | Evidence found | Contribution confidence | CV claim allowed? |
|---|---|---|---|
| Accounts & Wallet | `git log -- src/modules/accounts-wallet` shows the major implementation in commit `5697995` by Islam; later `ab004b8` by Ansary-33 includes fixes/integration. | Cannot verify personal ownership from prompt alone | Claim only after confirming Git identity; otherwise say “contributed to” only if team evidence supports it. |
| Financial integrity | Commit `5697995`, wallet repository, ledger migration, ADR-003, and integration tests. | High that feature exists; author attribution depends on identity | Feature can be described as project work; personal ownership is not proven for the current user. |
| Reconciliation | Same `5697995` commit plus later consumer/CI commits by Ansary-33. | Shared/uncertain | Do not claim sole implementation without authorship confirmation. |
| Shared infrastructure | Nest app, Prisma schema, CI, messaging, mocks, and later fixes have multiple authors. | Shared contribution | Safe to describe as team project technology, not sole authorship. |
| Documentation/design | ADRs, diagrams, requirements, phase reports. | Mixed authorship | Documentation/design contribution requires Git attribution. |
| Authentication | Guard contains explicit TODO for Student 1’s JWT guard; no JWT implementation found. | Not implemented | Do not claim authentication implementation. |

## 11. Critical Weaknesses & Risks

1. **No production authentication:** no JWT validation, password hashing, credential storage, session management, or customer ownership enforcement is present.
2. **Header-based admin fallback:** outside production, `x-user-role` can grant ADMIN to protected routes; this is useful for demos but unsafe if environment configuration is wrong.
3. **Callback authenticity gap:** TopUpNet/ElectroCo callbacks are deduplicated but no cryptographic sender verification is evident.
4. **Provider integrations are simulated:** Docker Compose uses mock billers, NetCo is a stub, and AquaCo is lightweight XML parsing rather than a verified SOAP integration.
5. **Reconciliation is manual:** no scheduler, secure file ingestion, or operational retry/quarantine process is shown.
6. **Potential replay of wallet commands:** payment idempotency exists, but equivalent idempotency protection for every top-up/hold/release request is not demonstrated.
7. **CSV validation is permissive:** missing headers/fields can become empty references or zero amounts and still flow toward persistence.
8. **Notification delivery is not real:** `ConsoleNotificationDelivery` logs JSON rather than sending through SMS/push/email providers.
9. **Limited observability:** structured application logging, metrics, traces, and alerting are not configured; Nest startup disables the default logger.
10. **Operational deployment is local:** self-hosted Compose deployment is present, but there is no evidence of a production environment, managed database, secrets management, backups, or rollback verification.

## 12. CV-Ready Project Description

### Recommended title

**PayLink — Wallet-Backed Bill Payment Platform**

### Verified stack

**TypeScript, NestJS, PostgreSQL, Prisma, RabbitMQ/amqplib, Docker, Docker Compose, GitHub Actions, Jest, Supertest, Swagger/OpenAPI, decimal.js, React/Vite.**

### Safe project summary

Team-built modular-monolith backend for bill inquiries and wallet-funded payments, integrating simulated utility providers and providing ledger-based wallet accounting, payment state management, reconciliation, notifications, and CI/container workflows.

## 13. Recommended CV Bullet Points

Use the personal-ownership wording only after reconciling it with Git authorship. The technical claims themselves are source-verified.

1. **Implemented ledger-derived wallet accounting** with fixed-precision `decimal.js` arithmetic, PostgreSQL `DECIMAL(18,4)` persistence, balanced double-entry journals, immutable financial records, and audit-log entries.  
   **Sources:** `src/shared/money/money.ts`; `src/modules/accounts-wallet/domain/ledger.entity.ts`; `src/modules/accounts-wallet/infrastructure/prisma-wallet.repository.ts`; wallet migration SQL.

2. **Built transactional wallet operations** for top-up, funds hold, capture, release, and refund approval using Prisma transactions, `SELECT ... FOR UPDATE` row locking, insufficient-balance checks, and rollback-safe ledger posting.  
   **Sources:** `src/modules/accounts-wallet/application/wallet.service.ts`; `src/modules/accounts-wallet/infrastructure/prisma-wallet.repository.ts`; `tests/integration/accounts-wallet/wallet-integrity.integration.test.ts`.

3. **Implemented payment idempotency and lifecycle control** with unique customer/idempotency-key constraints, request-hash conflict detection, replayable responses, persisted payment-state history, and database-enforced transition rules.  
   **Sources:** `src/modules/payment-processing/application/payment.service.ts`; `src/modules/payment-processing/infrastructure/prisma-payment.repository.ts`; `src/modules/payment-processing/domain/payment-state.ts`; Prisma schema/migration.

4. **Developed provider-agnostic biller integration boundaries** using ports, factory-selected adapters, timeout-aware HTTP calls, ElectroCo HMAC-SHA256 signing, AquaCo XML handling, and TopUpNet callback deduplication.  
   **Sources:** `src/modules/biller-integration/ports/biller-adapter.port.ts`; `src/modules/biller-integration/factory/biller-adapter.factory.ts`; provider adapter files; `src/modules/biller-integration/adapters/http-biller-adapter.ts`.

5. **Implemented evidence-based settlement reconciliation** that parses CSV settlements, matches biller references/amounts/statuses, classifies discrepancies, rejects duplicate file imports by hash, and resolves UNKNOWN payments only from definitive settlement evidence.  
   **Sources:** `src/modules/reconciliation/application/reconciliation.service.ts`; `src/modules/reconciliation/domain/settlement-matcher.ts`; `src/modules/reconciliation/infrastructure/prisma-reconciliation.repository.ts`; reconciliation tests.

Avoid claiming: JWT authentication, password hashing, Redis caching, rate limiting, real provider connectivity, real SMS/push delivery, production deployment, performance metrics, or sole ownership unless separately evidenced.

## 14. Technical Interview Preparation

| # | Question | What it tests | Relevant location | Current handling |
|---:|---|---|---|---|
| 1 | Why derive balances from ledger entries instead of storing mutable balance columns? | Financial auditability and invariants | `prisma-wallet.repository.ts`, wallet migration SQL | Implemented with derived balances and immutability triggers. |
| 2 | How does `SELECT ... FOR UPDATE` prevent two concurrent holds from overdrawing a wallet? | PostgreSQL locking/isolation | `prisma-wallet.repository.ts`, wallet integrity integration test | Implemented and tested for concurrent holds. |
| 3 | What prevents an unbalanced journal from being committed? | Double-entry accounting and DB constraints | `ledger.entity.ts`, wallet migration SQL | Domain and database checks both exist. |
| 4 | What happens if the same payment request is submitted twice with the same or different payload? | Idempotency semantics | `payment.service.ts`, `prisma-payment.repository.ts` | Replay/conflict/PROCESSING paths are implemented. |
| 5 | Why is a wallet hold committed before calling an external biller? | Distributed transaction trade-offs | `payment.service.ts`, ADR-003 | Deliberate two-phase hold; UNKNOWN retains funds pending evidence. |
| 6 | What race conditions remain if a user repeats a top-up or hold with a new reference? | Command idempotency and replay safety | wallet service/repository | Database locking prevents overdraft, but universal wallet-command idempotency is not demonstrated. |
| 7 | How does reconciliation classify amount and status mismatches, and how is UNKNOWN resolved? | Financial operations/recovery | `settlement-matcher.ts`, reconciliation service tests | Implemented with evidence-based resolution. |
| 8 | Why is using `system_configs` for event deduplication a trade-off? | Event processing persistence/design | `prisma-reconciliation.repository.ts` | Survives restart but is less expressive than a dedicated event-consumer table. |
| 9 | How would you secure the provider callback endpoint? | Webhook authentication and replay defense | provider adapters, payment controller, `admin-role.guard.ts` | Current code deduplicates keys but does not prove sender signature verification. |
| 10 | What is the difference between a retrying status query and a payment resubmission? | External side effects and idempotency | `payment-retry.worker.ts`, payment service | Worker queries status; it should not submit a second payment. |
| 11 | Why is RabbitMQ paired with a PostgreSQL outbox? | Durable event delivery | payment repository, messaging broker, ADR-004 | Outbox commits with payment; broker/worker consume asynchronously. |
| 12 | What would happen when RabbitMQ is unavailable? | Failure isolation and recovery | `rabbitmq-message-broker.ts`, notification worker | Broker reconnect/fallback/outbox behavior should be explained; no full DLQ strategy is shown. |
| 13 | How does the admin guard work, and why is its current design unsafe? | Authentication/RBAC | `src/shared/security/admin-role.guard.ts` | Uses `request.user` if present but allows non-production header fallback; JWT guard is missing. |
| 14 | What does the CI pipeline actually validate versus what remains unverified for production? | DevOps judgment | `.github/workflows/ci.yml`, `docker-compose.yml` | It validates build/tests/images/health and self-hosted Compose deployment, not cloud production readiness. |
| 15 | Which tests would you add for financial correctness? | Test design and edge cases | wallet/reconciliation/payment tests | Add deadlock-order tests, replay tests for wallet commands, malformed CSV, callback forgery, provider contract tests, and high-contention scenarios. |

## 15. Evidence Appendix — File Paths and Relevant Code Locations

### Core architecture

- `src/app.module.ts` — module composition.
- `src/app.ts` — global validation, exception filter, Swagger.
- `src/modules/*/*module.ts` — feature module boundaries.
- `src/shared/errors/domain-error.ts` and `src/infrastructure/http/domain-exception.filter.ts` — domain error mapping.

### Wallet and financial integrity

- `src/modules/accounts-wallet/application/wallet.service.ts` — registration, verification, top-up, hold, capture, release, refunds.
- `src/modules/accounts-wallet/domain/wallet.entity.ts` — wallet operation rules.
- `src/modules/accounts-wallet/domain/ledger.entity.ts` — ledger entries and balanced journals.
- `src/modules/accounts-wallet/infrastructure/prisma-wallet.repository.ts` — transactions, locks, balance derivation, persistence, audit logs.
- `src/shared/money/money.ts` — exact decimal value object.
- `src/infrastructure/database/prisma/schema.prisma` — account, wallet, ledger, payment, retry, callback, reconciliation models and indexes.
- `src/infrastructure/database/prisma/migrations/20261212160000_wallet_financial_integrity_foundation/migration.sql` — database triggers/views/constraints.
- `tests/unit/accounts-wallet/wallet-domain.test.ts` and `wallet-service.test.ts` — unit behavior.
- `tests/integration/accounts-wallet/wallet-integrity.integration.test.ts` — concurrency and rollback behavior.

### Payment, messaging, and reconciliation

- `src/modules/payment-processing/application/payment.service.ts` — orchestration, idempotency, provider outcomes, retries, callbacks.
- `src/modules/payment-processing/infrastructure/prisma-payment.repository.ts` — idempotency, payment transactions, outbox, retry persistence.
- `src/modules/payment-processing/application/payment-retry.worker.ts` — due retry polling.
- `src/infrastructure/messaging/rabbitmq-message-broker.ts` and `in-memory-message-broker.ts` — event transport.
- `src/modules/reconciliation/application/reconciliation.service.ts` — CSV parsing and resolution decisions.
- `src/modules/reconciliation/domain/settlement-matcher.ts` — matching rules.
- `src/modules/reconciliation/infrastructure/prisma-reconciliation.repository.ts` — atomic import and event deduplication.
- `src/modules/reconciliation/infrastructure/broker-reconciliation-consumer.ts` — event consumer boundary.

### Providers and security

- `src/modules/biller-integration/adapters/http-biller-adapter.ts` — common timeout/error handling.
- `src/modules/biller-integration/adapters/electroco.adapter.ts` — REST/HMAC behavior.
- `src/modules/biller-integration/adapters/aquaco.adapter.ts` — XML request/response behavior.
- `src/modules/biller-integration/adapters/topupnet.adapter.ts` — callback handling and in-memory duplicate tracking.
- `src/modules/biller-integration/adapters/netco.adapter.ts` — mocked provider.
- `src/shared/security/admin-role.guard.ts` — admin role check and explicit authentication TODO.
- `src/modules/payment-processing/api/payment.controller.ts` — payment/callback/admin endpoints.
- `src/modules/reconciliation/api/reconciliation.controller.ts` — admin settlement endpoint.

### Testing, CI, and deployment

- `package.json` — commands and verified dependencies.
- `config/jest.config.ts` — test discovery and configured 70% line thresholds.
- `tests/unit/`, `tests/integration/`, `tests/e2e/` — test organization.
- `.github/workflows/ci.yml` — CI stages and self-hosted Compose deployment.
- `Dockerfile` — multi-stage API image.
- `docker-compose.yml` — PostgreSQL, RabbitMQ, API, and mock providers.
- `docs/adr/ADR-003-idempotency-and-ledger-concurrency.md` and `ADR-004-reconciliation-and-event-evolution.md` — architectural intent compared against implementation.

### Git authorship evidence

- `git log -- src/modules/accounts-wallet` — major wallet implementation commit `5697995` by Islam; later integration/fix commit `ab004b8` by Ansary-33.
- `git log -- src/modules/reconciliation` — same mixed ownership pattern.
- `git shortlog -sne --all` — multiple contributors, so repository-wide features must not be presented as one person’s sole work.

