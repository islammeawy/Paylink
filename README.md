# PayLink

PayLink is a TypeScript/NestJS modular monolith for utility bill inquiries, wallet-backed payments, biller integrations, reconciliation, refunds, and operational administration. It is designed around a strict financial core: exact-decimal money calculations, append-only ledger entries, PostgreSQL transaction serialization, idempotent payment submission, and persisted state transitions.

The repository includes a NestJS REST backend, a React/Vite customer and admin web interface, PostgreSQL/Prisma persistence, RabbitMQ event transport, and mock implementations of several biller protocols. It is a software engineering portfolio project rather than a verified live production payment service.

## Key Features

### Implemented

- **Wallet and account management**: customer/agent registration, account verification, wallet balances, transaction history, top-ups, and refunds.
- **Double-entry ledger**: append-only `LedgerTransaction` and `LedgerEntry` records derive available and held balances; database triggers protect balanced journals and immutability.
- **Payment lifecycle**: bill inquiry, fraud evaluation, fee calculation, wallet hold, biller submission, callback/manual resolution, retry scheduling, and refund workflows across eight persisted payment states.
- **Idempotent payments**: `(customerId, idempotencyKey)` deduplication stores a request hash and replay payload to detect reused keys and conflicting requests.
- **Biller catalog**: active billers, service schemas, input-field validation, amount bounds, fee configurations, promotions, fraud limits, and runtime block management.
- **Provider adapters**:
  - ElectroCo REST with V1/V2 configuration and HMAC-SHA256 signing for V2 payment/status calls.
  - AquaCo XML-over-HTTP adapter.
  - TopUpNet asynchronous callback adapter.
  - NetCo adapter with simulated outcomes.
- **Reconciliation**: settlement CSV/record imports, duplicate-file protection, record matching, mismatch classification, and resolution of `UNKNOWN` payments when settlement evidence is definitive.
- **Notifications**: persisted notification logs, a bounded retry policy, polling workers, RabbitMQ consumers, and console delivery.
- **Operational API**: Swagger/OpenAPI UI, RFC-style domain error responses, global validation, health endpoint, and guarded administrative routes.
- **Web interface**: React/Vite UI for bill checkout, activity/receipts, preferences, registration, and a demo checkout fallback.

### Partially Implemented or Mocked

- ElectroCo, AquaCo, TopUpNet, and NetCo are adapter implementations; only mock billers are provided in local Compose. No real provider credentialed deployment is included.
- Callback HMAC verification is supported only when `BILLER_CALLBACK_SECRET` is configured. Several provider callback paths do not provide a verified sender identity.
- Notifications are delivered by console logging, not SMS, push, or email services.
- RabbitMQ is optional: without `RABBITMQ_URL`, the application uses an in-memory broker that does not survive restarts.
- Admin authorization supports `request.user.role` and a development-only `x-user-role` fallback. It is not backed by a completed JWT/password authentication implementation.
- Settlement import is exposed as an API workflow; no scheduled settlement downloader or cron reconciliation job is evidenced.

## Architecture

PayLink uses a modular monolith and ports-and-adapters structure. Modules are registered in [src/app.module.ts](src/app.module.ts), while application services depend on TypeScript port interfaces and infrastructure modules provide Prisma, RabbitMQ, or mock implementations.

```mermaid
flowchart LR
    UI[React + Vite Web UI] --> API[NestJS REST API]
    API --> WALLET[Accounts & Wallet]
    API --> CATALOG[Biller Catalog]
    API --> FRAUD[Fraud Checks]
    API --> FEES[Fees & Commissions]
    API --> PAY[Payment Processing]
    API --> NOTIFY[Notifications]
    API --> RECON[Reconciliation]

    PAY --> BILLERS[Biller Adapter Factory]
    BILLERS --> MOCK[ElectroCo / AquaCo / TopUpNet / NetCo mocks]
    PAY --> LEDGER[Wallet Ledger & Audit]
    PAY --> OUTBOX[Transactional Outbox]
    OUTBOX --> RABBIT[RabbitMQ or in-memory broker]
    RABBIT --> NOTIFY
    RABBIT --> RECON

    WALLET --> PG[(PostgreSQL)]
    CATALOG --> PG
    FRAUD --> PG
    FEES --> PG
    PAY --> PG
    NOTIFY --> PG
    RECON --> PG
```

### Module Responsibilities

| Module | Responsibility |
|---|---|
| `accounts-wallet` | Accounts, wallet balances, ledger journals, top-ups, holds, captures, releases, and refunds |
| `biller-catalog` | Biller/service definitions, input schemas, amount bounds, and runtime catalog administration |
| `fees-commissions` | Fixed, percentage/minimum, tiered fee strategies, promotions, and agent commissions |
| `fraud-checks` | Manual blocks, velocity checks, transaction bounds, and daily limits |
| `biller-integration` | Provider protocol adapters and biller adapter factory |
| `payment-processing` | Inquiry, idempotency, payment state machine, retries, callbacks, and resolution |
| `notifications` | Notification persistence, retry policy, polling, broker consumption, and delivery |
| `reconciliation` | Settlement import, matching, mismatch reporting, and UNKNOWN payment resolution |
| `infrastructure/database` | Prisma client and database module |
| `infrastructure/messaging` | RabbitMQ and in-memory message broker implementations |
| `shared` | Money, domain errors, events, audit, and admin security ports/utilities |

## Technology Stack

| Purpose | Technologies |
|---|---|
| Backend | TypeScript 5.7, NestJS 11, Express |
| API | Nest Swagger/OpenAPI, class-validator, class-transformer |
| Database | PostgreSQL 17, Prisma 6.19 |
| Financial math | Decimal.js; PostgreSQL `DECIMAL(18,4)` |
| Messaging | RabbitMQ 3 Management, `amqplib`; in-memory broker fallback |
| Frontend | React 19, Vite 6, Tailwind CSS 4, Lucide React |
| Testing | Jest 29, ts-jest, Supertest |
| Delivery | Docker, Docker Compose, GitHub Actions |

## Core Engineering Decisions

### Financial integrity

Wallet balances are derived from append-only ledger entries rather than stored mutable balance columns. Holds move money between customer available and held ledger accounts. Captures settle held funds and can distribute biller, fee, and agent commission entries. Refunds are implemented as compensating balanced journals.

Prisma write operations lock wallet rows with PostgreSQL `FOR UPDATE`, and migration SQL adds constraints/triggers for ledger journal balance and ledger immutability. The exact-decimal `Money` value object uses `Decimal.js` with controlled precision and `ROUND_HALF_UP`.

### Payment consistency

Payment writes use a persisted `(customerId, idempotencyKey)` record with a request hash. Replays can return the original payload; a reused key with a changed payload is rejected. The payment state pattern allows only explicit transitions, including preserving `UNKNOWN` for inconclusive provider outcomes.

### Reliability and eventing

Payment events and notification/outbox records are designed to survive process failures. A RabbitMQ topic exchange is used when configured; the application also provides broker consumer/retry logic and a process-local fallback. Provider calls use a 10-second abort timeout and convert transport/non-success responses into biller service domain errors.

### Module boundaries

Application services own use cases and inject repository/event/biller ports. NestJS modules expose public service tokens while infrastructure implementations remain replaceable. ESLint enforces import boundaries for module and domain dependencies.

### Trade-offs

- **Auditability versus derived reads:** no stored wallet balance means every balance calculation traverses ledger history or database aggregation.
- **Append-only finance:** corrections require compensating journal entries rather than changing historical rows.
- **Mock-first provider integration:** provider isolation and protocol behavior are testable, but real provider contracts and credentials are not demonstrated.
- **In-process fallback:** the in-memory broker is useful for local/test execution but has no cross-process durability.

## Project Structure

```text
src/
├── app.module.ts                 # Nest composition root
├── app.ts / server.ts            # Validation, Swagger, bootstrap
├── infrastructure/
│   ├── audit/                    # Prisma and console audit logger
│   ├── database/                 # Prisma service and schema
│   ├── http/                     # Domain exception filter
│   └── messaging/                # RabbitMQ and in-memory broker
├── modules/
│   ├── accounts-wallet/
│   ├── biller-catalog/
│   ├── biller-integration/
│   ├── fees-commissions/
│   ├── fraud-checks/
│   ├── notifications/
│   ├── payment-processing/
│   └── reconciliation/
└── shared/
    ├── errors/
    ├── events/
    ├── money/
    └── security/

tests/
├── unit/
├── integration/
└── e2e/

web/                              # React/Vite customer and admin UI
mock-billers/                     # Mock ElectroCo, AquaCo, and TopUpNet servers
docs/                             # Architecture, ADRs, diagrams, reports
scripts/perf/payment-load.mjs     # Payment load harness
.github/workflows/ci.yml          # Build, test, Docker, and local deployment pipeline
docker-compose.yml                # API, PostgreSQL, RabbitMQ, and mock billers
```

## Getting Started

### Prerequisites

- Node.js 22
- npm
- Docker and Docker Compose for the full local stack
- PostgreSQL 17 for integration/E2E database tests

### Full Docker Compose Stack

```bash
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

The Compose stack exposes:

| Service | Address |
|---|---|
| API | `http://localhost:3000` |
| Swagger UI | `http://localhost:3000/api/docs` |
| Health | `http://localhost:3000/health` |
| Web UI | Start separately at `http://localhost:5173` |
| RabbitMQ Management | `http://localhost:15672` |
| PostgreSQL | `localhost:5432` |
| Mock ElectroCo | `http://localhost:4001` |
| Mock AquaCo | `http://localhost:4002` |
| Mock TopUpNet | `http://localhost:4003` |

Compose runs Prisma migrations before the API process starts.

### Local Backend and Web UI

```bash
npm ci
npm run prisma:generate

# Start only infrastructure and mock billers
docker compose up -d db rabbitmq electroco aquaco topupnet

npx prisma migrate deploy \
  --schema=src/infrastructure/database/prisma/schema.prisma

npm run seed:catalog
npm run seed:fees
npm run seed:fraud

npm run dev
```

In a second terminal:

```bash
npm --prefix web ci
npm --prefix web run dev
```

The Vite server proxies `/api` and `/health` to `http://localhost:3000`.

### Environment Configuration

The repository provides [.env.example](.env.example). Do not place real credentials in committed environment files.

| Variable | Purpose |
|---|---|
| `PORT` | Backend HTTP port; default `3000` |
| `NODE_ENV` | Controls environment behavior, including admin header fallback |
| `DATABASE_URL` | PostgreSQL Prisma connection URL |
| `RABBITMQ_URL` | RabbitMQ AMQP URL; omit to use the in-memory broker |
| `ELECTROCO_API_URL` | ElectroCo adapter base URL |
| `ELECTROCO_API_VERSION` | `V1` or `V2` |
| `ELECTROCO_API_KEY` | Optional ElectroCo API key used by the HTTP adapter |
| `ELECTROCO_SIGNING_SECRET` | Secret used to sign ElectroCo V2 requests |
| `AQUACO_API_URL` | AquaCo adapter base URL |
| `TOPUPNET_API_URL` | TopUpNet adapter base URL |
| `BILLER_CALLBACK_SECRET` | Optional HMAC-SHA256 secret for callback verification |
| `PAYMENT_RETRY_POLL_MS` | UNKNOWN payment retry poll interval |
| `NOTIFICATION_POLL_MS` | Notification worker poll interval |
| `NOTIFICATION_RETRY_DELAY_MS` | Notification retry delay |
| `NOTIFICATION_CHANNELS` | Comma-separated configured channels |

For a local PostgreSQL instance, a typical development URL is:

```text
postgresql://paylink:paylink@localhost:5432/paylink?schema=public
```

The concrete credentials above are Compose development defaults, not production secrets.

## API Overview

Swagger/OpenAPI is available at `/api/docs` when the API is running.

### Accounts and Wallets

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/accounts` | Register customer or agent |
| `POST` | `/api/v1/accounts/:accountId/verify` | Verify account |
| `GET` | `/api/v1/accounts/search?q=...` | Search accounts |
| `GET` | `/api/v1/wallets/:walletId` | Get derived wallet balance |
| `GET` | `/api/v1/wallets/:walletId/history` | Get ledger history |
| `POST` | `/api/v1/wallets/top-up` | Simulate wallet top-up |
| `POST` | `/api/v1/refunds` | Request refund |
| `POST` | `/api/v1/admin/refunds/:refundRequestId/{approve,reject}` | Admin refund decision |

Example registration request:

```json
{
  "phoneNumber": "+201012345678",
  "fullName": "Sara Ahmed",
  "nationalId": "29801011234567",
  "role": "CUSTOMER"
}
```

### Bill Inquiries and Payments

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/billers` | List active billers and services |
| `GET` | `/api/v1/billers/:code/services/:serviceCode` | Get service schema and bounds |
| `POST` | `/api/v1/billers/services/:serviceId/validate` | Validate inputs and amount |
| `POST` | `/api/v1/inquiries` | Create bill inquiry and fee breakdown |
| `GET` | `/api/v1/inquiries/:id` | Get bill inquiry |
| `POST` | `/api/v1/payments` | Submit wallet payment |
| `GET` | `/api/v1/payments/:paymentId` | Get payment state |
| `POST` | `/api/v1/payments/callbacks/:billerCode` | Receive provider callback |
| `POST` | `/api/v1/payments/:paymentId/resolve` | Admin/manual UNKNOWN resolution |

Payment submission requires `Idempotency-Key`:

```http
POST /api/v1/payments
Idempotency-Key: payment-request-001
Content-Type: application/json
```

```json
{
  "customerId": "customer-1",
  "walletId": "wallet-1",
  "inquiryId": "inquiry-1",
  "billReference": "1234567890",
  "inputs": {
    "meter_number": "1234567890"
  }
}
```

### Administration

The following route groups require `AdminRoleGuard`:

- `/api/v1/admin/billers` and `/api/v1/admin/billers/:id/status`
- `/api/v1/admin/fees`
- `/api/v1/admin/promotions`
- `/api/v1/admin/fraud`
- `/api/v1/admin/reconciliation/settlements`
- `/api/v1/payments/admin/retry-config`
- `/api/v1/admin/refunds/:refundRequestId/{approve,reject}`

Outside production, an admin request may use `x-user-role: ADMIN`; some actions also accept `x-actor-id`. Production does not yet have a JWT/authentication guard that populates `request.user`.

Domain and HTTP failures use structured JSON with `status`, `detail`, `errorCode` where applicable, and `path`. For example:

```json
{
  "type": "https://paylink.local/problems/domain-error",
  "title": "ValidationError",
  "status": 422,
  "detail": "Payment inputs do not satisfy the biller service requirements",
  "errorCode": "INVALID_PAYMENT_INPUT",
  "path": "/api/v1/payments"
}
```

## Database Design

The Prisma schema is at [src/infrastructure/database/prisma/schema.prisma](src/infrastructure/database/prisma/schema.prisma).

```mermaid
erDiagram
    USER ||--o| WALLET : owns
    USER ||--o{ BILL_INQUIRY : creates
    USER ||--o{ PAYMENT : makes
    WALLET ||--o{ LEDGER_ENTRY : contains
    LEDGER_TRANSACTION ||--o{ LEDGER_ENTRY : has
    BILL_INQUIRY ||--o{ PAYMENT : produces
    PAYMENT ||--o{ PAYMENT_STATE_HISTORY : records
    PAYMENT ||--o| REFUND_REQUEST : refunds
    PAYMENT ||--o{ RETRY_ATTEMPT : retries
    PAYMENT ||--o{ NOTIFICATION_LOG : notifies
    BILLER ||--o{ BILLER_SERVICE : offers
    BILLER_SERVICE ||--o{ FEE_CONFIGURATION : uses
    BILLER ||--o{ PROMOTION : has
    SETTLEMENT_FILE ||--o{ SETTLEMENT_RECORD : contains
```

Important integrity constraints include:

- Unique wallet per user.
- Unique phone number per account.
- Unique `(customerId, idempotencyKey)` and `(billerCode, billerReference)` payment identities.
- Unique settlement file by biller, date, and file hash.
- Unique settlement record per file and biller reference.
- `DECIMAL(18,4)` monetary fields and append-only financial records.
- Deferrable database triggers for balanced ledger journals and immutable financial/audit records.

Indexes cover wallet history, ledger account types, payment state/creation time, idempotency expiry, notification status, retry schedules, fraud checks, and settlement matching.

## Testing and Quality

```bash
npm run test:unit
npm run test:integration
npm run test:e2e
npm run test:cov
npm run lint
npm run build
npm --prefix web run build
```

Integration suites require `RUN_DB_INTEGRATION=true` and a reachable PostgreSQL database. The Jest configuration enforces a global 70% line-coverage threshold and 70% for `src/shared/**/*.ts`, but this README does not claim a verified coverage percentage.

### Verified Locally

The following commands were executed successfully at repository revision:

```text
npm run test:unit -- --silent
36 suites passed, 165 tests passed

npm run lint -- --quiet
Passed

npm run build
Passed

npm --prefix web run build
Passed after npm --prefix web ci installed locked dependencies
```

The E2E command was also run:

```text
5 suites passed
3 suites failed
16 tests passed
11 tests failed
```

The failures were database-dependent suites because PostgreSQL was unavailable at `localhost:5432`; Docker Desktop was not running when validated.

Important unit scenarios include:

- Wallet domain validation and insufficient-funds behavior.
- Concurrent hold and rollback behavior.
- Payment state transitions and idempotency.
- Fee strategies and fee/promotion calculations.
- Fraud chain components and runtime limits.
- Biller adapter request/response behavior and outage handling.
- Notification retry policy and delivery repository behavior.
- Settlement matching and reconciliation resolution.
- Admin guard and callback/payment security behavior.
- Domain exception response mapping.

## Security and Reliability

### Implemented

- Global whitelist/forbid-non-whitelisted validation for incoming DTOs.
- Structured domain and HTTP exception responses.
- PostgreSQL transaction locks and derived balance checks.
- Append-only ledger, audit logging, and financial mutation triggers.
- Idempotency records and request-hash conflict detection.
- Explicit payment state transitions and persisted state history.
- Optional callback HMAC-SHA256 verification.
- 10-second biller HTTP abort timeout.
- RabbitMQ ACK/NACK behavior and persisted retry/outbox patterns.
- Development-only admin header fallback clearly disabled by `NODE_ENV=production`.

### Known Security Gaps

- No implemented JWT or password credential model is included.
- Admin authorization has no global identity provider populating `request.user`.
- No HTTP rate limiting is evidenced.
- Callback verification is not mandatory unless `BILLER_CALLBACK_SECRET` is configured.
- Notification delivery is console-only.
- TopUp and account operations should not be considered production deposit or identity workflows.

## Limitations and Future Improvements

- Add real JWT/password authentication and a global auth guard.
- Replace the development-only admin header fallback with identity-backed RBAC.
- Add mandatory callback signature verification and replay protection for real biller integrations.
- Integrate real SMS, push, and email providers.
- Add provider contract tests and sandbox credentials.
- Introduce scheduled settlement download/import and an operational reconciliation dashboard.
- Add dead-letter exchanges and backoff policies for broker consumers.
- Add integration test infrastructure that always provisions PostgreSQL in local and CI workflows.
- Add Redis or equivalent only if caching requirements are demonstrated; no Redis implementation exists today.
- Remove or clearly isolate the demo checkout and simulated top-up workflows.
- Add distribution/replication and a deployment target with secret management before describing the system as production-ready.

## Screenshots and Demo

No screenshots or demo assets are stored in the repository. The web UI and Swagger URL are available only as local development endpoints unless the application is deployed by the operator.

## CI and Deployment

[.github/workflows/ci.yml](.github/workflows/ci.yml) implements:

- Node.js 22 setup and `npm ci`
- Prisma generate/validate
- PostgreSQL 17 service provisioning
- Prisma migration deployment
- Lint, unit, integration, E2E, and coverage commands
- Backend build
- Docker Compose configuration and image builds
- Compose stack startup and `/health` polling
- A self-hosted `main` branch deployment step that starts the local Compose stack

The deployment job is a local/self-hosted Compose deployment, not evidence of a cloud production environment or a zero-downtime rollout mechanism.

## License

No license file or license metadata is present in the repository. Reuse and distribution terms should be clarified before publication or adoption.
