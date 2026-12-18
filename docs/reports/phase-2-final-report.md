# PayLink — Phase 2 Final Report

**Course:** Advanced Software Engineering  
**Project:** PayLink Utility Bill-Payment and Digital Wallet Backend  
**Final milestone:** 'final' (60da090)  
**Phase 1 baseline:** 'phase-1' (f83842e)  
**Submission date:** 18 December 2026  
**Repository:** https://github.com/islammeawy/Paylink  
**Team ownership:** Student 1 — requirements/foundation; Student 2 — catalog, fees, fraud, wallet financial integrity and audit; Student 3 — payment processing, state lifecycle, notifications and reconciliation; Student 4 — biller adapters, ElectroCo v2, mock billers, messaging/DevOps. Instructor/TA: [NEEDS VERIFICATION].

> **Evidence policy.** This report distinguishes source implementation, recorded historical claims, and fresh execution on the current Windows checkout. Unsupported claims remain [NEEDS VERIFICATION].

## Abstract

Between f83842e and 60da090, PayLink evolved from an architectural foundation into a substantially implemented NestJS modular monolith. The final tree contains public NestJS ports, PostgreSQL/Prisma persistence, exact-decimal fee and wallet logic, idempotent payment orchestration, ledger integrity migrations, audit logging, runtime administration, three biller adapters, RabbitMQ plus transactional outbox reliability, notifications, reconciliation, and hard-case tests. The final source is materially broader than Phase 1; however, local execution on this checkout was constrained by the absence of a PostgreSQL server at localhost:5432, and no verified performance benchmark result is present.

## 1. Phase 1 → Phase 2 Evolution

| Dimension | Phase 1 (f83842e) | Final (60da090) |
|---|---|---|
| Architecture | Planned modular monolith, ports and State pattern | Implemented modules, public ports, adapters, workers and persistence |
| Wallet | Foundation/placeholder boundaries | Wallet service, ledger/refund entities, Prisma repository and integrity migrations |
| Payments | State model, stubs and contracts | Persistent payment service, idempotency, callbacks, retries, controller and repository |
| Billers | Reserved adapter directories | ElectroCo, AquaCo, TopUpNet adapters plus factory and mock server |
| Events | Shared event contracts/stubs | RabbitMQ AMQP broker, in-memory fallback and PostgreSQL outbox safety net |
| Audit | Console-oriented boundary | PrismaAuditLogger writing audit_logs with SHA-256 payload hashes |
| Reconciliation | Requirement/design | Settlement matching, persistence, consumer and public resolution contract |
| Testing | Foundation suites | Final tree has 34 unit suites; fresh local results and limitations are in §10 |

The final diff reports 142 changed files and approximately 13,054 insertions / 1,605 deletions relative to phase-1; the exact diff is reproducible with git diff phase-1..final.

## 2. Final Architecture and Module Boundaries

The final system remains a modular monolith. PaymentProcessingModule composes payment orchestration through public ports for wallet, catalog, fees, fraud, biller integration and notifications. AccountsWalletModule, BillerCatalogModule, FeesCommissionsModule, FraudChecksModule, BillerIntegrationModule, NotificationsModule and ReconciliationModule own their application contracts and infrastructure adapters. Cross-module code is not intended to import another module’s Prisma repository or internal domain classes.

~~~mermaid
flowchart LR
  Client[Customer / Agent / Admin] --> Controllers[NestJS controllers]
  Controllers --> Apps[Application services]
  Apps --> Ports[Public ports]
  Ports --> Wallet[Accounts & Wallet]
  Ports --> Catalog[Biller Catalog]
  Ports --> Fees[Fees & Commissions]
  Ports --> Fraud[Fraud Checks]
  Ports --> Biller[Biller Integration]
  Apps --> PaymentDB[(Payment Prisma repository)]
  Apps --> Outbox[(Transactional outbox)]
  Outbox --> Broker[RabbitMQ / in-memory broker]
  Broker --> Notify[Notifications]
  Broker --> Recon[Reconciliation]
  Wallet --> Ledger[(PostgreSQL ledger)]
~~~
*Figure 1. Final module and infrastructure boundary.*

### 2.1 Public NestJS ports

The final source exposes application contracts such as WalletPort, WalletRepositoryPort, PaymentPort, PaymentRepositoryPort, FeeCalculatorPort, FraudCheckerPort, BillerAdapterPort, NotificationPort, ReconciliationPort, MessageBrokerPort and AuditLoggerPort. The ports are the stable seams used by orchestration, tests and replaceable infrastructure.

## 3. Exact-Decimal Financial Calculations

The shared Money value object and decimal.js back financial calculations. Fee strategies implemented in src/modules/fees-commissions/domain/ are:

* FixedFeeStrategy;
* PercentageWithMinFeeStrategy; and
* TieredFeeStrategy.

Amounts remain strings/decimal values at application boundaries and are stored in Prisma DECIMAL(18,4) fields. The final prompt log specifically records correction of ElectroCo v2 piaster conversion from JavaScript floating-point multiplication to Money.of(...).multiply(100, 0), avoiding '1.005' conversion drift. This is a source-level implementation claim; no benchmark is implied.

## 4. Wallet Integrity: Transactions and Advisory Locks

Wallet hold, capture and release operations are implemented through PostgreSQL transactions and the wallet repository. Final ADR-003 documents row locking (SELECT ... FOR UPDATE) and PostgreSQL advisory-lock coordination for financial operations. Append-only LedgerTransaction and LedgerEntry rows represent movements; database triggers reject unbalanced journals and negative wallet balances. A payment hold moves funds from available to held; capture consumes held funds; definitive refusal releases held funds. Unknown outcomes retain the hold.

~~~mermaid
sequenceDiagram
  participant P as PaymentService
  participant W as WalletPort
  participant DB as PostgreSQL transaction
  participant L as Ledger
  P->>W: hold(totalAmount, paymentId)
  W->>DB: lock wallet / advisory coordination
  DB->>L: balanced hold journal
  DB-->>W: committed hold
  P->>P: call biller after hold commit
  alt confirmed
    P->>W: capture(paymentId)
    W->>DB: balanced capture journal
  else refused
    P->>W: release(paymentId)
    W->>DB: balanced release journal
  else ambiguous
    P->>P: state UNKNOWN; keep hold
  end
~~~
*Figure 2. Wallet and ledger transaction flow.*

## 5. Audit Logging

PrismaAuditLogger implements AuditLoggerPort, writes audit_logs, captures actor/action/entity/old/new values and reason, and computes a SHA-256 payload hash when one is not supplied. The final schema and migration define the audit table. This supports administrative traceability, but the report does not claim external compliance certification.

## 6. Runtime Admin APIs and Security

The final controllers provide runtime administration for catalog, fees, fraud limits, payment retry configuration, manual UNKNOWN resolution and reconciliation operations. AdminRoleGuard checks request.user.role === "ADMIN"; a non-production x-user-role: ADMIN fallback exists for local tests, while the production image requires the authentication layer to populate request.user. Manual UNKNOWN resolution is guarded because it can capture or release money. The repository records a previous unguarded route as a review finding that was fixed.

## 7. Implemented Design Patterns

### 7.1 Strategy

The three fee strategies listed in §3 implement a common fee policy and are selected through the resolver/configuration path. This keeps fee variation out of payment orchestration and permits runtime configurations and promotions.

### 7.2 Chain of Responsibility

The fraud chain is ordered Blocked → Velocity → Bounds → Daily Limit. Each handler can reject and stop evaluation; otherwise it forwards the decision. The final prompt log records a correction so daily usage is aggregated as bill amounts for the customer’s UTC day, excluding fees. Atomic coordination of concurrent daily-limit checks remains a documented integration limitation.

### 7.3 State

Payment states are persisted and validated by the State model. Terminal states are COMPLETED, REJECTED and REFUNDED; UNKNOWN is resolved only by late confirmation, definitive refusal, callback, retry query, manual admin action or settlement evidence. The retry worker queries status and does not resubmit a second charge.

## 8. ADR-004 Dual-Reliability Messaging

ADR-004 records the final dual-reliability design:

1. Payment lifecycle facts are written to a PostgreSQL transactional outbox.
2. RabbitMqMessageBroker publishes persistent messages to the paylink.events AMQP topic exchange when RABBITMQ_URL is configured.
3. BrokerNotificationConsumer and BrokerReconciliationConsumer have separate durable queues and routing patterns.
4. NotificationWorker polls pending outbox rows as a durable safety net.
5. Broker consumers retry subscription startup with backoff and reset AMQP connection/channel state on close/error; the final closure commit documents these fixes.
6. Reconciliation persists observed eventId values, so deduplication survives process restart; notification records are also idempotent.
7. InMemoryMessageBroker supports tests and local fallback when RabbitMQ is unavailable/configuration is absent.

~~~mermaid
flowchart LR
  P[Payment transaction] --> O[(Outbox row)]
  P --> F[Committed payment fact]
  O --> Poll[Outbox polling worker]
  F --> Pub[RabbitMQ publisher]
  Pub --> Q1[Notifications queue]
  Pub --> Q2[Reconciliation queue]
  Poll --> Q1
  Q1 --> N[Notification records / retry]
  Q2 --> D[(Persistent eventId deduplication)]
  D --> R[Settlement reconciliation / public PaymentService]
~~~
*Figure 3. RabbitMQ plus outbox reliability flow.*

## 9. Data Model and Lifecycle

The final ERD retains the Phase 1 core and adds/fully wires idempotency, retry, notification, settlement, audit and financial-integrity structures.

~~~mermaid
erDiagram
  USERS ||--|| WALLETS : owns
  WALLETS ||--o{ LEDGER_ENTRIES : posts
  PAYMENTS ||--o{ LEDGER_TRANSACTIONS : creates
  LEDGER_TRANSACTIONS ||--|{ LEDGER_ENTRIES : balances
  PAYMENTS ||--o{ PAYMENT_STATE_HISTORY : records
  PAYMENTS ||--o{ NOTIFICATION_LOGS : emits
  PAYMENTS ||--o{ PAYMENT_RETRY_SCHEDULES : schedules
  PAYMENTS ||--o| REFUND_REQUESTS : requests
  BILLERS ||--|{ BILLER_SERVICES : provides
  BILLERS ||--o{ SETTLEMENT_FILES : submits
  SETTLEMENT_FILES ||--o{ SETTLEMENT_RECORDS : contains
  PAYMENTS ||--o{ IDEMPOTENCY_KEYS : protects
  USERS ||--o{ AUDIT_LOGS : acts
~~~
*Figure 4. Final ERD abstraction; authoritative details are in the final Prisma schema and migrations.*

~~~mermaid
stateDiagram-v2
  [*] --> INITIATED
  INITIATED --> REJECTED : validation / fraud / funds fail
  INITIATED --> FUNDS_HELD : wallet hold
  FUNDS_HELD --> SENT_TO_BILLER : dispatch
  SENT_TO_BILLER --> COMPLETED : confirmation
  SENT_TO_BILLER --> FAILED : definitive refusal
  SENT_TO_BILLER --> UNKNOWN : timeout / ambiguous
  UNKNOWN --> COMPLETED : callback / query / settlement confirms
  UNKNOWN --> FAILED : refusal / no-payment evidence
  FAILED --> REFUNDED : release held funds
~~~
*Figure 5. Final payment lifecycle.*

## 10. Testing and Quality Evidence

### 10.1 Fresh local execution in this audit

| Command | Fresh result | Evidence / execution context |
|---|---|---|
| npm run lint | **PASS** | Local Windows checkout, 18 Dec 2026 |
| npm run build | **PASS** | Local Windows checkout, TypeScript tsc |
| npm run test:unit | **PASS: 34 suites, 158 tests** | Local Windows checkout, Jest --runInBand --silent |
| npm run test:integration | **PASS: 6 passed suites; 1 skipped; 12 passed tests; 5 skipped** | Local run; database-backed integration configuration available for this command |
| npm run test:e2e | **FAIL: 3 passed, 3 failed; 13 passed, 11 failed** | Failures were Prisma connection errors to localhost:5432; wallet-financial-hard-cases.test.ts, app.test.ts and manual-resolution auth passed |
| npm run test:cov | **FAIL as a command** | Coverage was generated; E2E DB failures caused non-zero exit |

The requested “34 unit suites / 161 unit tests” expectation is only partly verified: 34 suites is verified, but the current checkout executed 158 unit tests. The 161 figure is therefore [NEEDS VERIFICATION] for a different CI/revision context. The current coverage artifact reports 75.48% statements and 74.73% lines overall. Jest config enforces 70% global lines and 70% lines under src/shared/**/*.ts; because the coverage command exited on failed E2E tests, a passing threshold/CI result for the final tag is not claimed here.

### 10.2 Hard-case tests

biller-outage-resilience.test.ts contains a public-port test-double scenario where ElectroCo HTTP 503 becomes UNKNOWN, the held amount is 102.50 EGP, and AquaCo completes independently. The source assertion is present, but this test was not part of the current E2E run’s passing set; its execution result is [NEEDS VERIFICATION]. wallet-financial-hard-cases.test.ts contains duplicate-idempotency, timeout/Unknown, admin resolution, concurrency and reconciliation cases and passed as part of the fresh local E2E run where the environment allowed the test file to execute. The exact source assertions and run output are the evidence boundary; no production-biller benchmark is inferred.

### 10.3 CI/CD

.github/workflows/ci.yml configures PostgreSQL 17 on host port 5433, generates/validates Prisma, runs lint, unit, integration, E2E and coverage, uploads coverage/ as coverage-report, builds the application and mock-biller images, validates Compose and performs health checks. A GitHub Actions result for tag 60da090 is not available in this checkout; therefore CI pass/fail and artifact retention are [NEEDS VERIFICATION] beyond the workflow definition.

## 11. Biller Outage Isolation and Financial Hard Cases

The adapter layer normalizes REST/JSON ElectroCo, SOAP/XML AquaCo and asynchronous TopUpNet behavior behind BillerAdapterPort. ElectroCo v2 uses piasters and HMAC-SHA256 signing; AquaCo explicitly treats HTTP 5xx as unavailable; callbacks use constant-time signature comparison when configured. The hard-case harness isolates a biller failure so an ElectroCo outage cannot prevent an AquaCo payment from completing. In the source scenario, ElectroCo’s total is 102.50 EGP and remains held while AquaCo completes. This is verified as a test assertion, not as a live external integration result.

## 12. Performance Harness

scripts/perf/payment-load.mjs is a load harness with configurable base URL, target RPS, duration and p95 threshold. It checks /health, counts successes/client/server/network errors, calculates achieved RPS and p50/p95/p99 latency, and exits non-zero when no request succeeds, error rate is too high, RPS is low, p95 exceeds the threshold or the target is unreachable. The default NFR target is 100 payments/sec for 60 seconds and p95 ≤500 ms. No completed execution output or verified benchmark result exists in the repository audit; performance results are [NEEDS VERIFICATION].

## 13. Security, Reliability and Fault Isolation

Controls include customer-scoped idempotency with request hashes, callback deduplication, admin guards, HMAC callback verification, exact decimal arithmetic, database locking, balanced ledger triggers, persistent event deduplication, outbox replay, retry backoff, and separation of notification failure from financial state. Remaining limitations include production authentication integration, atomic coordination of concurrent daily-limit checks, real notification providers, external biller credentials, and the need to run the complete suite in the configured Node 22/Compose CI environment.

## 14. Code Review Findings and Copilot Resolution Record

The final prompt/handoff documents seven review findings fixed in the closure work: persistent reconciliation event deduplication; subscription retry/backoff; AMQP disconnect state resets; preserving outbox replay on publish failure; strict load-harness guards for health/zero-success/4xx-only/low-RPS cases; an audit/logging ordering issue; and a broken documentation link. One additional improvement remains deferred/limited: production authentication must populate request.user, and concurrent daily-limit reservation needs team-level atomic coordination. The exact review wording/model provenance is taken from repository documentation; external Copilot/GitHub review metadata is [NEEDS VERIFICATION].

## 15. AI Usage, Prompt Log and Contributions

docs/prompt-log.md records AI-assisted requirements, diagram, implementation, review and correction prompts. The log distinguishes accepted outputs from rejected suggestions, including immediate refund on timeout, invented payment states, localhost inside containers, resubmission after timeout, notification-induced rollback and floating-point piaster conversion. Individual ownership is summarized in the final README and student handoff documents. Contribution percentages, instructor identity and formal review attribution are not present with sufficient evidence and are [NEEDS VERIFICATION].

## 16. Known Limitations and Future Improvements

* Run the final CI/Compose workflow with generated Prisma client and PostgreSQL/RabbitMQ services.
* Publish a captured performance run with environment, workload, RPS and percentile results.
* Complete production authentication and callback identity integration.
* Coordinate concurrent daily-limit reservations atomically across module owners.
* Replace console notification and mock-biller behavior with managed provider adapters where required.
* Add operational metrics, tracing, backups, migration rollback procedures and secrets management.

## 17. Conclusion

The final tag delivers the major architectural and financial-integrity objectives established in Phase 1: public module boundaries, exact-decimal calculations, transactional wallet movement, deterministic payment states, biller isolation, audit records, resilient event delivery and hard-case verification. The evidence does not support presenting every requested metric as a clean final CI result: local E2E and coverage commands are environment-blocked, the 161-test figure is not reproduced, and performance execution is unverified. The repository is therefore best characterized as a substantially implemented and well-documented final submission with explicit remaining integration and evidence tasks.

## References

- Git tags/commits: phase-1=f83842e; final=60da090.
- docs/adr/ADR-001-modular-monolith.md through ADR-004-reconciliation-and-event-evolution.md.
- docs/student2-deliverables-summary.md, docs/student2-handoff-for-students-3-4.md, docs/student3-architecture-and-changes.md, docs/prompt-log.md.
- config/jest.config.ts, .github/workflows/ci.yml, src/infrastructure/database/prisma/schema.prisma and migrations.
- tests/e2e/biller-outage-resilience.test.ts, tests/e2e/wallet-financial-hard-cases.test.ts, scripts/perf/payment-load.mjs.
