---
trigger: always_on
description: PayLink Hexagonal Modular Monolith, financial integrity, event outbox, testing, and AI enforcement mechanisms.
---

# PayLink Architecture & Engineering Rules

Follow these 7 architectural rules and 9 enforcement mechanisms whenever designing, generating, refactoring, or reviewing code in the PayLink repository.

## Core Architectural Rules

### Rule 1 — Domain Independence
- Domain files (`src/modules/*/domain/**`) **cannot** import NestJS (`@nestjs/*`), Prisma, PostgreSQL (`pg`), RabbitMQ/message brokers, or HTTP/Express libraries.
- **Allowed:** Pure TypeScript business logic, domain entities, value objects, state machines, domain errors, and `src/shared/{money,errors,events}`.
- **Forbidden:** Framework or persistence imports such as `import { Injectable } from "@nestjs/common"`, `import { Pool } from "pg"`, or `import { PrismaService } from ...`.

### Rule 2 — Application Owns Use Cases
- All business operations must be represented by explicit application use cases in `src/modules/*/application/` (for example: `DebitWallet`, `HoldWalletFunds`, `CreatePayment`, `ProcessBillerPayment`).
- Controllers and webhook handlers in `api/` must remain thin transport adapters (request validation, auth, DTO mapping, status codes) and **must not** contain financial or domain business rules.

### Rule 3 — Infrastructure Implements Ports
- Database repositories and external service adapters (`src/modules/*/infrastructure/**`, `src/modules/biller-integration/adapters/**`, `src/infrastructure/**`) must implement interfaces (ports) defined by `application/`, `domain/`, or `biller-integration/ports/`.
- Do not let your persistence layer (`pg`, Prisma, or SQL queries) become your business logic.

### Rule 4 — Modules Own Their Data
- Each module owns its own tables and data model (`accounts-wallet` owns wallets & ledger data; `payment-processing` owns payments & idempotency data; `biller-catalog` owns billers & services).
- Other modules **must not** directly query or update another module's tables.
- Cross-module collaboration must happen strictly through explicit application contracts (exported module ports/facades) or domain events (`src/shared/events/`).

### Rule 5 — Financial Integrity Comes First
- Every balance-changing operation (top-up, hold, capture, release/refund, agent commission) must be **atomic**, **concurrency-safe** (e.g., transactional row locking or conditional balance updates so balances never go negative), and recorded in the double-entry ledger.
- Never update a wallet balance (`available_balance`, `held_balance`) without creating the corresponding balanced ledger entries and audit record in the same transaction.
- Use exact decimal/integer arithmetic (`src/shared/money/`) — never floating-point arithmetic.
- Enforce the canonical 8 payment states (`Initiated`, `FundsHeld`, `Rejected`, `SentToBiller`, `Completed`, `Failed`, `Unknown`, `Refunded`); never auto-refund a payment in `Unknown`.

### Rule 6 — Events Represent Completed Facts
- Publish domain/integration events (such as `PaymentCompleted`, `PaymentFailed`, `PaymentPending`, `PaymentRefunded`) **only** when the relevant business transition and database state have actually been committed.
- Use a transactional outbox (`src/infrastructure/messaging/` + `src/infrastructure/database/`) for reliable publication so events are never lost or emitted for rolled-back transactions.

### Rule 7 — Test Before Integration
- Follow TDD: write failing tests before implementing or refactoring behavior.
- Every application use case and domain rule must have meaningful unit tests in `tests/unit/`.
- Financial edge cases (concurrency, idempotency, double-entry ledger invariants, timeout/refund flows) must have integration tests in `tests/integration/` against a real PostgreSQL test database, and end-to-end flows in `tests/e2e/`.

### Rule 8 — Automatic Prompt Logging
- For **every feature, architectural change, design, implementation, refactoring, or test** the user prompts for, automatically append an entry to `docs/prompt-log.md` under `## Prompt Log Table` (before the `---` divider, preserving all existing rows).
- Follow the exact table format in `docs/prompt-log.md`:
  `| Date | Author | Stage | Tool and model | Prompt | Summary of answer | Verdict (accepted, fixed, rejected) and why |`
- **Date:** Current date in `YYYY-MM-DD` format (matching existing rows such as `2026-11-22`).
- **Author:** Always log as `Student 1` unless explicitly told otherwise.
- **Stage:** Match the task stage (e.g., `Architecture`, `Design`, `Implementation`, `Testing`, `Refactoring`, `DevOps / CI`).
- **Tool and model:** Name Antigravity and the active model in human-readable form.
- **Prompt & Summary:** Record the prompt (or faithful representation) and a concise summary of what was generated/implemented.
- **Verdict:** Be explicit (`**Accepted:** ...`, `**Fixed:** ...`, or `**Rejected:** ...`) and explain why, including any corrections or constraints applied.

---

## Mandatory Enforcement Mechanisms

Always use and verify these mechanisms when generating or reviewing PayLink changes:

| Mechanism | What it protects | Concrete implementation in PayLink |
| :--- | :--- | :--- |
| **NestJS module boundaries** | Module organization and dependencies | Each folder in `src/modules/*` exposes only public contracts/facades through its `*.module.ts` `exports` array; `src/app.module.ts` is the composition root. |
| **TypeScript interfaces** | Contracts between layers | Define outbound/inbound ports as TypeScript `interface`s (and injection tokens) in `application/` or `ports/` before writing implementations. |
| **ESLint import restrictions** | Prevent forbidden dependencies | Enforced in `eslint.config.mjs` via `no-restricted-imports` on `domain/`, `application/`, `api/`, `ports/`, and `shared/`. Always run `npm run lint`. |
| **Dependency injection** | Connect interfaces to implementations | Bind port tokens to concrete `infrastructure/` or `adapters/` classes in NestJS module `providers` (`{ provide: TOKEN, useClass: Impl }`). |
| **Unit tests** | Business logic correctness | Pure domain & use-case tests with mocked ports in `tests/unit/`, run via `npm run test:unit`. |
| **Integration tests** | Database and infrastructure behavior | Real PostgreSQL transaction, locking, ledger, idempotency, and adapter tests in `tests/integration/`, run via `npm run test:integration`. |
| **E2E tests** | Complete business workflows | Full HTTP + mock-biller workflow tests (including the 8 hard cases) in `tests/e2e/`, run via `npm run test:e2e`. |
| **Pull request reviews** | Architecture and code quality | Every PR uses `.github/pull_request_template.md` and requires teammate review + `docs/prompt-log.md` verification before merge. |
| **CI pipeline** | Prevent broken code from merging | `.github/workflows/ci.yml` runs `npm run lint`, `test:unit`, `test:integration`, `test:e2e`, `test:cov`, and `npm run build` on every push/PR. |
