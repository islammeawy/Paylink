# PayLink — Phase 1 Architecture Report

**Course:** Advanced Software Engineering  
**Project:** PayLink Utility Bill-Payment and Digital Wallet Backend  
**Milestone:** `phase-1` (`f83842e`)  
**Submission date:** 25 November 2026 *(repository requirement target; final submission date [NEEDS VERIFICATION])*  
**Repository:** [https://github.com/islammeawy/Paylink](https://github.com/islammeawy/Paylink)  
**Team / roles:** Student 1 — requirements and foundation; Student 2 — requirements Part B, use cases, class and ER diagrams; Student 3 — payment behavior and state/sequence diagrams; Student 4 — [NEEDS VERIFICATION at this tag].  
**Instructor / TA:** [NEEDS VERIFICATION]

> **Scope note.** This report is a historical snapshot. It describes files and decisions reachable from commit `f83842e`; later implementation work is intentionally excluded.

## Abstract

PayLink is specified as a backend for paying Egyptian electricity, water, mobile and internet bills from a digital wallet. Phase 1 establishes the requirements baseline, a NestJS modular-monolith direction, hexagonal boundaries, the payment lifecycle, the initial PostgreSQL/Prisma data model, API intentions, and a quality workflow. Most business modules are represented as ports, domain objects, controllers, seeds, or placeholders; the payment-processing and wallet execution paths are not yet the final production implementation at this milestone. The central architectural concern is financial ambiguity: an external timeout must not cause an automatic refund when the biller may already have accepted the payment.

## 1. Executive Summary and Problem Statement

The system bridges retail customers and agents with heterogeneous billers. It must preserve money, make fees explainable, tolerate provider failures, and leave an audit trail. The Phase 1 requirements document identifies three principal risks: duplicate or lost wallet funds, incompatible biller protocols, and ambiguous external outcomes. It therefore proposes a two-phase hold/settle model, an eight-state payment lifecycle, idempotency keys, exact decimal storage, adapter isolation, and reconciliation.

The deliverable at this milestone is an architecture and testable foundation, not a claim that every use case is implemented. The repository contains the Phase 1 requirements, diagrams, initial Prisma migration, catalog/fee/fraud modules, and payment State-pattern wiring. Accounts, wallet, biller adapters, and messaging are largely placeholders or ports at this tag.

## 2. Requirements Baseline

### 2.1 Functional requirements

The SRS defines US-01–US-28, covering registration/KYC, wallet balance and ledger history, top-up, catalog discovery, inquiry, payment initiation, idempotency, payment states, holds, biller refusal and timeout handling, adapter integration, callbacks, fees/promotions, agent commission, fraud rules, support search and blocking, notifications, runtime administration, audit logging, reconciliation, refunds and statistics. Phase 1 treats these as the target scope; implementation status is not inferred from their presence in the SRS.

### 2.2 Non-functional requirements

The requirements baseline calls for exact decimal arithmetic, ledger invariants, deterministic state transitions, resilience to biller/network failure, auditability, modularity, and automated testing. Quantitative targets recorded in the requirements include 100 payments/second for 60 seconds, p95 latency ≤500 ms, zero unexpected double charges, and at least 70% domain coverage. These are requirements targets, not Phase 1 benchmark results.

### 2.3 Financial hard cases

| Case | Required behavior at Phase 1 | Evidence status |
|---|---|---|
| Duplicate request | Customer-scoped idempotency key prevents a second payment | Planned contract; implementation at this tag is not a final payment service |
| Insufficient funds | Reject before biller dispatch | Requirement and port-level design |
| Biller timeout | Transition to `Unknown`; retain the hold | Requirement, state diagram and sequence design |
| Biller refusal | `SentToBiller → Failed → Refunded`; release hold | Requirement and refund sequence design |
| Concurrent wallet operations | Serialize/lock wallet movement and preserve double-entry balance | Planned; wallet execution is not present at final form |
| Notification failure | Retry independently; never reverse a completed payment | Planned |
| Fee change during payment | Bind the quoted inquiry fee to the payment | Data-model assumption |

## 3. Scope, Actors and Use Cases

In scope are customer/agent bill payment, biller catalog and inquiry, fee calculation, fraud checks, wallet/ledger foundations, support/admin controls, notifications and reconciliation design. Real interbank clearing, physical POS drivers, production SMS/push gateways and polished frontend UI are out of scope for this phase. The use-case source is `docs/design/use-case.mmd`; it identifies customers, agents, support, administrators, auditors, upstream billers and notification providers.

## 4. Hexagonal Architecture

Phase 1 adopts a NestJS modular monolith with hexagonal architecture inside each business module. Domain code is intended to remain independent of Prisma, HTTP and vendor protocols. Application services coordinate use cases through inbound and outbound ports; infrastructure adapters implement those ports.

```mermaid
flowchart LR
  Client[Customer / Agent / Admin] --> HTTP[HTTP controllers]
  HTTP --> APP[Application services]
  APP --> DOMAIN[Domain entities and policies]
  APP --> PORTS[Outbound ports]
  PORTS --> DB[Prisma / PostgreSQL]
  PORTS --> BILLER[Biller adapters]
  PORTS --> MSG[Notification / event adapters]
  DOMAIN -. no infrastructure dependency .- DB
```
*Figure 1. Phase 1 hexagonal boundary; ports and adapters are the intended dependency direction.*

## 5. Module Decomposition and Ownership

| Module | Phase 1 responsibility | Phase 1 evidence |
|---|---|---|
| Biller Catalog | Billers, services, input schemas, catalog administration | Implemented catalog domain/application/Prisma adapter and controllers |
| Fees & Commissions | Fee configuration, promotions, strategies, commissions | Domain/application/Prisma adapter and admin controller |
| Fraud Checks | Blocked account, velocity, bounds and daily-limit checks | Domain chain handlers, application service and repository adapter |
| Payment Processing | Payment orchestration and lifecycle | Ports, stubs, State pattern, module wiring and tests; not final persistence/orchestration |
| Accounts & Wallet | Wallet/ledger boundary | Directory and ports were reserved; final wallet implementation is later work |
| Biller Integration | Protocol adapters and factory | Ports/directories reserved; concrete adapters are later work |
| Notifications / Reconciliation | Event/notification and settlement boundaries | Reserved directories and requirements; later implementation is not Phase 1 |

```mermaid
flowchart TB
  PP[Payment Processing]
  BC[Biller Catalog]
  FC[Fees & Commissions]
  FR[Fraud Checks]
  AW[Accounts & Wallet]
  BI[Biller Integration]
  PP --> BC
  PP --> FC
  PP --> FR
  PP -. planned port .-> AW
  PP -. planned port .-> BI
```
*Figure 2. Phase 1 module boundaries and intended dependencies.*

## 6. Planned Design Patterns

### 6.1 Strategy

Fee policies are represented by `FeeStrategy` and named strategies in `src/modules/fees-commissions/domain/`: fixed fee, percentage with minimum fee, and tiered fee. The Strategy pattern is intended to allow fee rules to vary without changing the payment orchestrator. Phase 1 provides the design/domain components; runtime configuration and final integration are not claimed here.

### 6.2 Chain of Responsibility

Fraud evaluation is decomposed into handlers for blocked account, velocity, single-transaction bounds and daily limit. The chain can stop at the first failed rule and returns a policy decision. This is the planned order and domain structure at the milestone; later hardening and transaction coordination are outside this report.

### 6.3 State

The Phase 1 State pattern models exactly eight states: `Initiated`, `FundsHeld`, `SentToBiller`, `Completed`, `Failed`, `Unknown`, `Refunded`, and `Rejected`. `Completed`, `Rejected` and `Refunded` are terminal. A timeout moves to `Unknown` and does not automatically refund. This rule is the most important correctness constraint in the architecture.

```mermaid
stateDiagram-v2
  [*] --> Initiated
  Initiated --> Rejected : validation/fraud/funds fail
  Initiated --> FundsHeld : hold succeeds
  FundsHeld --> SentToBiller : dispatch
  SentToBiller --> Completed : confirmed
  SentToBiller --> Failed : refused
  SentToBiller --> Unknown : timeout/ambiguous
  Unknown --> Completed : late confirmation
  Unknown --> Failed : definitive refusal
  Failed --> Refunded : release hold
```
*Figure 3. Phase 1 payment lifecycle.*

## 7. Initial Data Model and ERD

The Phase 1 Prisma migration and `docs/design/er-diagram.mmd` establish users, wallets, payments, inquiries, idempotency keys, billers, biller services, fee configurations, promotions, ledger transactions/entries, payment history, fraud blocks, velocity attempts, audit logs, refund requests, settlement files/records and notification logs. Monetary columns are designed as `DECIMAL(18,4)`. The ERD is a design baseline; the final schema at `60da090` is materially larger and is documented separately.

```mermaid
erDiagram
  USERS ||--|| WALLETS : owns
  USERS ||--o{ PAYMENTS : initiates
  USERS ||--o{ BILL_INQUIRIES : requests
  PAYMENTS ||--o{ PAYMENT_STATE_HISTORY : records
  PAYMENTS ||--o{ LEDGER_TRANSACTIONS : generates
  LEDGER_TRANSACTIONS ||--|{ LEDGER_ENTRIES : balances
  BILLERS ||--|{ BILLER_SERVICES : provides
  BILLER_SERVICES ||--o{ FEE_CONFIGURATIONS : uses
  BILLERS ||--o{ PROMOTIONS : runs
```
*Figure 4. Initial ERD abstraction; the authoritative Phase 1 source is `docs/design/er-diagram.mmd` and the Prisma migration.*

## 8. Initial API and Swagger Contract

Phase 1 controllers expose catalog, fee/commission and fraud administration routes, with payment-processing ports and module integration prepared for later REST orchestration. The repository contains a NestJS application and Swagger-oriented API documentation in the project design material. Exact endpoint completeness at this tag is [NEEDS VERIFICATION]; later final endpoints must not be back-projected into Phase 1.

Expected contracts include public biller/service discovery, inquiry validation, fee preview, admin updates, fraud configuration, and a payment request carrying a customer, wallet, inquiry, bill reference, inputs and an idempotency key. The contract requires structured domain errors and role-protected administrative actions.

## 9. Git Workflow and Quality Strategy

The history shows a `phase-1` tag at `f83842e` and later work on `develop` with merge commits. The project uses pull-request templates, GitHub Actions, ESLint, TypeScript compilation and Jest configuration. Phase 1 quality strategy is to keep domain logic unit-testable, isolate infrastructure with ports and stubs, use integration tests for Prisma adapters, and reserve E2E tests for HTTP boundaries. CI result figures for this historical tag are [NEEDS VERIFICATION]; no Phase 1 execution result is claimed in this report.

## 10. Architectural Decisions and Assumptions

1. **Modular monolith:** accepted in ADR-001 to retain clear boundaries without distributed deployment complexity.
2. **Hexagonal modules:** domain rules depend on ports rather than Nest/Prisma/vendor classes.
3. **Two-phase funds:** hold before biller dispatch; capture or release only after a definitive outcome.
4. **Unknown is safe:** ambiguous external outcomes retain funds and require later evidence.
5. **Exact money:** decimal storage and a shared money abstraction are required; floating-point arithmetic is prohibited for financial values.
6. **Data ownership:** each module should own its tables and expose public application contracts.
7. **External systems are replaceable:** biller protocols, notification delivery and persistence are adapters.

## 11. Phase 1 Evidence Boundary

This report was reconstructed from `phase-1` using Git history, tracked files, the requirements and design documents, Prisma migration/schema, source layout and tests. It intentionally does **not** report final wallet transactions, advisory locks, RabbitMQ, outbox polling, `PrismaAuditLogger`, runtime admin APIs, benchmark results or final test counts as Phase 1 features. Those belong to later commits or remain [NEEDS VERIFICATION].

## References

- Commit/tag: `f83842e` / `phase-1`.
- `docs/requirements.md`, `docs/design/*.mmd`, `docs/diagrams.md`.
- `docs/patterns/strategy-fees-commissions.md`, `docs/patterns/chain-of-responsibility-fraud-checks.md`.
- `docs/adr/ADR-001-modular-monolith.md`.
- `config/jest.config.ts`, `.github/workflows/ci.yml`, `src/infrastructure/database/prisma/schema.prisma`.
