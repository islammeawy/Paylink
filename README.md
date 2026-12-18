# PayLink

**Utility Bill-Payment & Digital Wallet Backend** — A NestJS modular monolith built with Hexagonal Architecture (Ports & Adapters), exact-decimal financial math, transactional outbox + RabbitMQ eventing, and PostgreSQL concurrency controls.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](package.json)
[![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)](package.json)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)](docker-compose.yml)
[![Prisma](https://img.shields.io/badge/Prisma-6.19-2D3748?logo=prisma&logoColor=white)](src/infrastructure/database/prisma/schema.prisma)
[![RabbitMQ](https://img.shields.io/badge/RabbitMQ-3--Management-FF6600?logo=rabbitmq&logoColor=white)](docker-compose.yml)
[![CI](https://img.shields.io/badge/GitHub%20Actions-CI%2FFD-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)

---

## Overview & Key Capabilities

- **Hexagonal Architecture (Ports & Adapters):** Strict separation of `domain/`, `application/`, `infrastructure/`, and `api/` layers enforced by [eslint.config.mjs](eslint.config.mjs). Domain layers are pure TypeScript with zero framework or database imports.
- **Exact-Decimal Financial Math:** All EGP calculations use `Money` (`decimal.js`, `precision: 20`, `ROUND_HALF_UP`) in [src/shared/money/](src/shared/money/index.ts), eliminating floating-point drift.
- **Concurrency & Idempotency:** PostgreSQL `pg_advisory_xact_lock` serializes per-customer velocity checks (`> 5` attempts in `60s` -> `10m` block) and atomic runtime limit updates; payment endpoints enforce `Idempotency-Key` deduplication.
- **Dual-Reliability Messaging:** PostgreSQL transactional `outbox_events` paired with RabbitMQ (`paylink.events` topic exchange) via `MessageBrokerPort` (falling back to `InMemoryMessageBroker` when `RABBITMQ_URL` is unset).
- **Biller Outage Fault Isolation:** Per-biller adapters (`ElectroCo` v1/v2 REST, `AquaCo` SOAP XML, `TopUpNet` Async Webhook, `NetCo` Batch CSV) isolate downstream timeouts/503 outages (`UNKNOWN` state, funds remain held) without affecting other billers.
- **Runtime Admin APIs:** Zero-downtime administration of billers, service schemas/bounds, fee strategies, zero-fee UTC promotions, fraud limits, and customer blocks, audited to `audit_logs` via `PrismaAuditLogger`.

---

## Architecture & Modules

```text
src/
├── app.module.ts
├── infrastructure/
│   ├── audit/              # PrismaAuditLogger & ConsoleAuditLogger
│   ├── database/           # PrismaService, DatabaseModule, migrations
│   ├── http/               # DomainExceptionFilter (RFC-style error mapping)
│   └── messaging/          # RabbitMqMessageBroker & InMemoryMessageBroker
├── modules/
│   ├── accounts-wallet/    # Customer/agent accounts, wallets, double-entry ledger, refunds
│   ├── biller-catalog/     # Billers, services, input schemas, min/max bounds
│   ├── biller-integration/ # ElectroCo (v1/v2), AquaCo, TopUpNet adapters & factory
│   ├── fees-commissions/   # Fixed, Percentage+Min, Tiered fees, promotions, 40% commission
│   ├── fraud-checks/       # Blocked, Velocity, Bounds, Daily Limit chain + runtime config
│   ├── notifications/      # Outbox + RabbitMQ consumer, SMS/PUSH/EMAIL 3-attempt retry
│   ├── payment-processing/ # 8-state payment lifecycle, idempotency, Unknown retries
│   └── reconciliation/     # Settlement CSV matcher & RabbitMQ event consumer
└── shared/                 # Money VO, DomainError hierarchy, events, security, audit port
```

### Design Patterns Used
- **Strategy Pattern** (`fees-commissions`): [docs/patterns/strategy-fees-commissions.md](docs/patterns/strategy-fees-commissions.md)
- **Chain of Responsibility** (`fraud-checks`): [docs/patterns/chain-of-responsibility-fraud-checks.md](docs/patterns/chain-of-responsibility-fraud-checks.md)
- **State Pattern** (`payment-processing`): [docs/patterns/state-payment-processing.md](docs/patterns/state-payment-processing.md)
- **Adapter & Factory** (`biller-integration`): [docs/patterns/adapter-factory-biller-integration.md](docs/patterns/adapter-factory-biller-integration.md)
- **Dual-Reliability Eventing** (`ADR-004`): [docs/adr/ADR-004-reconciliation-and-event-evolution.md](docs/adr/ADR-004-reconciliation-and-event-evolution.md)

---

## Getting Started

### Prerequisites
- **Node.js 22 LTS** & **npm**
- **Docker** & **Docker Compose**

### Option 1: Full Docker Compose Stack
Starts PostgreSQL 17, RabbitMQ (AMQP `5672` + Management UI `15672`), mock billers (`electroco:4001`, `aquaco:4002`, `topupnet:4003`), and the PayLink API (`3000`):

```bash
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

- **Health Check:** `http://localhost:3000/health`
- **Swagger / OpenAPI UI:** `http://localhost:3000/api/docs`

### Option 2: Local Backend Server + Web UI (`:3000` & `:5173`)
1. **Start infrastructure & mock billers** (PostgreSQL `5432`, RabbitMQ `5672`, ElectroCo `4001`, AquaCo `4002`, TopUpNet `4003`):
   ```bash
   npm ci
   npm run prisma:generate
   docker compose up -d db rabbitmq electroco aquaco topupnet
   npx prisma migrate deploy

   # Idempotent seeds (safe to run multiple times; never overwrite runtime admin edits)
   npm run seed:catalog
   npm run seed:fees
   npm run seed:fraud
   ```
2. **Configure local `.env`** (for local Node.js runs outside Docker):
   ```env
   DATABASE_URL=postgresql://paylink:paylink@localhost:5432/paylink?schema=public
   RABBITMQ_URL=amqp://paylink:paylink@localhost:5672
   ELECTROCO_API_URL=http://localhost:4001
   AQUACO_API_URL=http://localhost:4002
   TOPUPNET_API_URL=http://localhost:4003
   ```
3. **Start the Backend API (`:3000`) & Web UI (`:5173`)** in two terminals:
   ```bash
   # Terminal 1 — Backend API (watch mode; or use: npm run build && npm start)
   npm run dev

   # Terminal 2 — PayLink Web App (proxies /api and /health -> http://localhost:3000)
   npm --prefix web install
   npm --prefix web run dev
   ```
4. **Open the App:**
   - **Web App:** `http://localhost:5173` (Customer Sign In / Register, or **Admin** tab with username `admin` and password `admin`)
   - **Health Check:** `http://localhost:3000/health`
   - **Swagger / OpenAPI UI:** `http://localhost:3000/api/docs`

---

## Testing, Quality & Performance Harness

```bash
# Static analysis & TypeScript build
npm run lint
npm run build

# Unit tests (no DB required)
npm run test:unit

# Integration & E2E suites (requires running PostgreSQL at localhost:5432)
RUN_DB_INTEGRATION=true npm run test:integration
npm run test:e2e
RUN_DB_INTEGRATION=true npm run test:cov

# Scoped throughput harness (100 req/s for 60s against running stack + seeded wallets)
npm run perf:payments
```

---

## CI/CD & Release Tags

- **Pipeline:** [.github/workflows/ci.yml](.github/workflows/ci.yml) runs `prisma:generate`, `prisma:validate`, `prisma migrate deploy`, `npm run lint`, `npm run test:unit`, `npm run test:integration` (`RUN_DB_INTEGRATION=true`), `npm run test:e2e`, `npm run test:cov` (uploading `coverage/` via `actions/upload-artifact@v4`), `npm run build`, Docker image builds, Compose health checks, and local `main` deployment.
- **Release Tags:**
  - `phase-1`: `f83842e`
  - `final`: `60da090`

---

## Documentation

| Document | Description |
| :--- | :--- |
| [docs/requirements.md](docs/requirements.md) | Functional & non-functional requirements, user stories, ambiguities |
| [docs/diagrams.md](docs/diagrams.md) | System design diagrams overview ([docs/design/](docs/design/class-diagram.mmd)) |
| [docs/adr/ADR-001-modular-monolith.md](docs/adr/ADR-001-modular-monolith.md) | ADR-001: Hexagonal modular monolith architecture |
| [docs/adr/ADR-002-module-communication-and-data-ownership.md](docs/adr/ADR-002-module-communication-and-data-ownership.md) | ADR-002: Module communication & strict table ownership |
| [docs/adr/ADR-003-idempotency-and-ledger-concurrency.md](docs/adr/ADR-003-idempotency-and-ledger-concurrency.md) | ADR-003: Idempotency & double-entry ledger concurrency |
| [docs/adr/ADR-004-reconciliation-and-event-evolution.md](docs/adr/ADR-004-reconciliation-and-event-evolution.md) | ADR-004: Transactional outbox + RabbitMQ event evolution |
| [docs/prompt-log.md](docs/prompt-log.md) | AI prompt engineering log & review verdicts |
| [docs/student2-deliverables-summary.md](docs/student2-deliverables-summary.md) | Student 2 TDD history, coverage, ports, & REST inventory |
| [docs/student2-handoff-for-students-3-4.md](docs/student2-handoff-for-students-3-4.md) | Integration handoff guide for Students 3 & 4 |
| [docs/student3-architecture-and-changes.md](docs/student3-architecture-and-changes.md) | Student 3 payment lifecycle & notification notes |
| [docs/student4-electroco-v2-change-request.md](docs/student4-electroco-v2-change-request.md) | Student 4 ElectroCo v2 change request report |
| [docs/deployment-comparison-and-rollback.md](docs/deployment-comparison-and-rollback.md) | Local vs. cloud deployment comparison & rollback |

---

## Team & Roles

- **Student 2 (Business Rules & Configuration):** `biller-catalog`, `fees-commissions` (Strategy), `fraud-checks` (Chain of Responsibility), `shared/`
- **Student 3 (Payment Execution & Notifications):** `payment-processing` (State), `notifications`
- **Student 4 (Biller Integration & Reconciliation):** `biller-integration` (Adapter & Factory, ElectroCo v2), `reconciliation`
- **Student 1 (Accounts, Wallet & Foundation):** `accounts-wallet`, `audit_logs`, initial Docker/CI/Prisma setup
