# Student 3: Payment Processing and Notifications

Implementation record for Phases 1–5 of PayLink Phase 2. This document summarizes the architecture, patterns, phase deliverables, test coverage, and integration dependencies. The State pattern entry is in [the catalogue](patterns/state-payment-processing.md); the complete Phase 5 reference is in the section below.

## Architecture and module boundaries

PayLink uses a NestJS modular monolith with ports-and-adapters (hexagonal) architecture inside business modules. The accepted project direction is documented in [ADR-001: Modular Monolith](adr/ADR-001-modular-monolith.md).

Student 3's modules separate responsibilities by layer:

- `src/modules/payment-processing/domain/` contains payment entities, state values and transitions, and idempotency rules.
- `src/modules/payment-processing/application/` coordinates payment use cases through public application ports.
- `src/modules/payment-processing/infrastructure/` adapts payment persistence and event publishing.
- `src/modules/notifications/domain/` contains reusable message templates and notification rules.
- `src/modules/notifications/application/` coordinates notification processing through ports and workers.
- `src/modules/notifications/infrastructure/` adapts notification persistence and delivery providers.

`PaymentProcessingModule` composes the payment service with the shared database and public Nest module/port contracts for wallet, biller catalog, fees, fraud, biller integration, and notifications. Student 3 does not import internal `domain/`, `infrastructure/`, `api/`, or `adapters/` code from other students. Student 2's data is accessed through its public ports, not direct table queries. Decimal calculations use `src/shared/money`.

`NotificationsModule` owns its repository and delivery ports. It consumes payment lifecycle outcomes but does not call payment or wallet mutation operations. Both modules are wired through Nest dependency injection and use the shared database module for persistence.

## Design patterns and reliability choices

### State pattern

`payment-state.pattern.ts` defines state handlers and allowed next states; invalid transitions raise `InvalidPaymentStateTransitionError`. The payment entity coordinates the current state, and the repository persists transitions with their history. The flow covers in-progress, unknown, completed, rejected, failed, and refunded outcomes.

### Ports and adapters

Payment orchestration calls the wallet, biller catalog, fee calculator, fraud checker, and biller gateway through public contracts. Repository and event publisher ports isolate persistence and event delivery. Notification delivery and persistence are similarly behind ports, allowing provider implementations and test doubles to change without coupling domain logic to infrastructure.

### Idempotency

Payment requests use a customer-scoped idempotency key and payload hash. Repeating the same key and payload returns the saved response; reusing a key with different content is a conflict. In-progress acquisition prevents concurrent requests from repeating a wallet hold or biller charge. Biller callbacks use callback IDs and payload hashes so duplicate or conflicting callbacks cannot resolve the same payment twice.

### State history and transactional outbox

Payment state history and lifecycle outbox records are written by the Student 3 repository alongside payment changes. Notifications poll canonical lifecycle events from the PostgreSQL outbox in creation order. Outbox work is acknowledged after notification work is persisted. The direct payment publisher is still an in-memory stub; Docker Compose does not configure RabbitMQ or Kafka.

### Retry workers

Ambiguous biller outcomes become `UNKNOWN` while the wallet hold stays in place. Persisted status queries are scheduled at 1, 5, and 15 minutes. The worker queries status only and never submits a second payment. Definitive confirmation captures held funds; definitive refusal releases them.

Notification delivery has a separate retry path. Delivery attempts are persisted, and after three failed attempts the notification is marked `UNDELIVERED`. Notification errors do not change payment state, wallet balances, or payment completion.

### Templates and delivery adapters

Success, failure, and rejection notifications use reusable templates. SMS and push are the default configured channels; email can be enabled through `NOTIFICATION_CHANNELS`. `ConsoleNotificationDelivery` is a local provider stub, not a production SMS, push, or email integration.

## Phase 1 — Docker catch-up, state pattern, and history

The Phase 1 catch-up checked the state/history implementation against the container setup and removed container-host assumptions from configuration. The API uses Compose service names such as `db`, `electroco`, `aquaco`, and `topupnet`; database and biller URLs are provided through environment variables instead of hardcoded host-local addresses. `PAYMENT_RETRY_POLL_MS` configures the payment worker in the API container. `Dockerfile.dockerignore` excludes local secrets, generated output, and tooling from the API image context; Docker uses this Dockerfile-specific ignore file rather than the legacy uppercase `.Dockerignore`.

The payment state handler and persistence history were wired into the payment module and repository. State transitions validate allowed edges and persist history records so later outcomes and invalid transition attempts are observable. The event publishing adapter remains a stub, while repository outbox records provide the persisted lifecycle source used by notifications.

**Phase 1 areas:** `src/modules/payment-processing/domain/payment-state.pattern.ts`, `payment-state.enum.ts`, `payment-state.ts`, `payment.entity.ts`; payment repository and module wiring; `.env.example`, `docker-compose.yml`, and `Dockerfile.dockerignore`.

## Phase 2 — Payment orchestration and edge cases

`PaymentServiceImpl` validates incoming requests and uses Student 2's public `BILLER_CATALOG_SERVICE`, `FEE_CALCULATOR`, and `FRAUD_CHECKER` ports. Validation and policy checks run before an idempotency record is acquired. Domain errors are surfaced as validation/policy outcomes; fraud rejection is treated as a policy rejection rather than a transport failure.

After validation, the flow acquires idempotency, calculates the total with shared `Money`, and places a wallet hold through Student 1's wallet port before invoking Student 4's biller gateway port. A confirmed success captures the held funds, transitions to `COMPLETED`, and writes the success lifecycle event. A definitive refusal releases the hold, records failure/refund history, and writes a failure event with a reason. A timeout or unknown biller result transitions to `UNKNOWN`; the hold remains in place while status queries are scheduled for 1, 5, and 15 minutes. Those retries query biller status without submitting a second charge.

`handleBillerCallback` accepts the shared callback payload, validates payment and biller identifiers, and deduplicates by callback ID. Duplicate callbacks return the existing result; callbacks cannot change a terminal payment. Delayed definitive outcomes capture or release the existing hold, record history, and publish the corresponding lifecycle outcome.

**Phase 2 areas:** `src/modules/payment-processing/application/payment.service.ts`, `payment.port.ts`, `payment.repository.port.ts`, `payment-event-publisher.port.ts`, `payment-retry.worker.ts`; `src/modules/payment-processing/infrastructure/prisma-payment.repository.ts`, `stub-payment-event-publisher.ts`; `payment-processing.module.ts`; shared money/error utilities and public external module ports.

## Phase 3 — Event-driven notifications

`NotificationsModule` provides an application service, worker, repository port/adapter, reusable templates, and a delivery port/provider. It consumes canonical payment lifecycle events from the PostgreSQL outbox. Completed, failed, and rejected outcomes map to separate success, failure, and rejection messages. Failure messages include the recorded reason; `UNKNOWN` is not treated as failure.

Notification identity is deterministic per payment and channel. Duplicate events do not reset delivery attempts, and older outcomes are ignored. Outbox items are processed in creation order and marked published only after notification work is persisted. Delivery failures are retried up to three attempts (with `NOTIFICATION_RETRY_DELAY_MS`, five seconds by default); after the third failed attempt, the notification is `UNDELIVERED`.

Notification processing writes notification records and consumes outbox rows only. It has no payment service dependency and never updates a payment or wallet. A provider failure or `UNDELIVERED` result therefore cannot undo a completed payment.

**Phase 3 areas:** `src/modules/notifications/domain/message-templates.ts`; `src/modules/notifications/application/notification.port.ts`, `notification.service.ts`, `notification.worker.ts`; `src/modules/notifications/infrastructure/prisma-notification.repository.ts`, `console-notification-delivery.ts`; `notifications.module.ts`; notification unit tests.

## Phase 4 — Automated verification

The lifecycle integration harness exercises payment and notification services through agreed public ports, using in-memory repositories and provider/biller/wallet test doubles where integrations are not available. It covers:

1. Duplicate payment requests creating one payment and one charge.
2. ElectroCo taking 12 seconds, resulting in `UNKNOWN` with funds held.
3. AquaCo refusing a payment, releasing the hold and triggering a failure notification.
4. Three failed SMS delivery attempts ending in `UNDELIVERED`, without changing payment completion.
5. Duplicate TopUpNet success callbacks completing a payment only once.
6. Invalid state transitions, complete state-history and outbox recording, persisted 1/5/15-minute retry scheduling, and no resubmission or hold release for unresolved outcomes.

The repository unit tests mock Prisma; lifecycle tests use test doubles and do not import other students' internal folders. The suite also includes existing database-backed integration and E2E tests.

**Phase 4 test areas:** `tests/integration/payment-processing/payment-lifecycle.integration.test.ts`; unit tests under `tests/unit/payment-processing/` and `tests/unit/notifications/`, including `payment-history.repository.test.ts`, `payment-retry-schedule.test.ts`, and `notification-service.test.ts`.

### Verification record

- In the earlier Phase 4 run recorded for this implementation, PostgreSQL 17 ran through Compose, all 36 suites and 151 tests passed, coverage reported 77.73% total lines, module-domain coverage 86.59% lines and 81.76% branches, and Student 3 payment/notification domain coverage 100% lines and 76.92% branches. Lint passed.
- In a later CI-style run on the then-current `develop`, lint passed and 27 unit suites (129 tests), 6 integration suites (22 tests), and 5 E2E suites (21 tests) passed. The full 172-test coverage run completed, but its configured global line threshold failed at 69.13% against 70%.
- Phase 5 targeted verification passed: Student 3 payment/service and guard unit suites (6 tests), daily aggregation repository cases (2 tests; 2 unrelated cases skipped by the name filter), isolated manual-resolution HTTP tests (2 tests), and `npm run lint`.
- A broad host unit/E2E attempt is blocked by the Windows Prisma client not being generated: one existing repository case reports `Prisma.Decimal is not a constructor`, and AppModule E2E setup reports that `@prisma/client` has not initialized. The targeted tests avoid that environment issue; rerun the full suite/build in the configured Node 22 CI/container environment.
- The Windows host Prisma client was not generated successfully because the required engine download was unavailable. The Alpine Docker image build was also attempted, but dependency installation stalled at `npm ci`; therefore a completed Docker image build was not verified. The integration tests were run against a fresh Compose PostgreSQL database using the `db` service hostname.
- `git diff --check` passed during branch reconciliation. Test results above refer to their recorded revisions; rerun CI on the merged `develop` tip for the definitive current result.

## Phase 5 — Architecture, API, Demo, and Submission

This document records the Phase 5 handoff for Student 3's Payment Processing and Notifications work. The final submission deadline is December 18, 2026. The State pattern catalogue entry is in [state-payment-processing.md](patterns/state-payment-processing.md); AI prompts and rejected or corrected suggestions are recorded in [prompt-log.md](prompt-log.md).

Phase 5 completes the architecture and lifecycle reference, the State pattern catalogue, the Student 3 REST/API contract, Docker-aware README setup notes, the AI prompt/review log, and the 8-minute demo/submission checklist. The review also fixed two concrete Phase 1–4 defects: fraud evaluation now receives the UTC-day bill-only total, and manual `UNKNOWN` resolution requires an admin role.

**Phase 5 areas:** `docs/patterns/state-payment-processing.md`, `README.md`, `docs/prompt-log.md`, Student 3's payment controller/service/repository, and focused Student 3 unit/HTTP tests.

### Architecture and ownership

PayLink is a NestJS modular monolith. Student 3 uses ports and adapters inside `src/modules/payment-processing/` and `src/modules/notifications/`:

- Payment domain: payment entity, eight states, state handlers, transition rules, and idempotency data.
- Payment application: orchestration through public ports for Student 1's wallet, Student 2's biller catalog/fees/fraud services, and Student 4's biller gateway.
- Payment infrastructure: Prisma repository, payment history/outbox persistence, and the Phase 1 in-memory event publisher stub.
- Notification domain/application/infrastructure: message templates, outbox worker, notification repository, and delivery adapter.

The payment flow reads biller data only through `BILLER_CATALOG_SERVICE`, calculates fees through `FEE_CALCULATOR`, and asks `FRAUD_CHECKER` for a policy decision. Student 3 does not access Student 2's tables. Decimal values use the shared `Money` value object. Notification processing consumes payment lifecycle events and writes notification data; it has no wallet or payment mutation dependency.

The current event path uses PostgreSQL outbox polling. Docker Compose does not include RabbitMQ or Kafka. `StubPaymentEventPublisher` remains a stub for direct publication, while the repository persists lifecycle outbox rows for notification consumption.

### Payment lifecycle

### States and valid transitions

| State | Valid next state(s) | Meaning |
| --- | --- | --- |
| `INITIATED` | `FUNDS_HELD`, `REJECTED` | Request recorded; funds can be reserved or policy can reject it. |
| `FUNDS_HELD` | `SENT_TO_BILLER` | Total amount is reserved before submission. |
| `SENT_TO_BILLER` | `COMPLETED`, `FAILED`, `UNKNOWN` | Biller confirms, definitively refuses, or returns an ambiguous outcome. |
| `UNKNOWN` | `COMPLETED`, `FAILED` | Later query/callback confirms or refuses the original request. |
| `FAILED` | `REFUNDED` | Held funds are released after definitive failure. |
| `COMPLETED` | none | Terminal success. |
| `REJECTED` | none | Terminal policy/input rejection before biller submission. |
| `REFUNDED` | none | Terminal failure after held funds are released. |

Invalid examples include `UNKNOWN -> REFUNDED`, `COMPLETED -> FAILED`, and `REJECTED -> FUNDS_HELD`. State history records prior and next states, cause, actor, and time. See the [State pattern catalogue entry](patterns/state-payment-processing.md) and [payment state diagram](design/payment-state.mmd).

### Request validation and idempotency

Before a wallet hold, payment processing checks the inquiry, customer/reference match, inquiry expiry, biller input schema, fees, and fraud policy. It then acquires an idempotency record scoped by customer and `Idempotency-Key`, using a request hash:

- Same customer, key, and payload: return the saved/original result; do not hold or charge twice.
- Same customer and key with different payload: return a conflict.
- Matching key still in `PROCESSING`: return a conflict indicating the original request is running.

The amount submitted to fraud evaluation is the bill amount excluding fee. Daily usage is calculated from the Student 3 payment repository as the UTC-day sum of bill amounts for `COMPLETED` and in-flight states (`INITIATED`, `FUNDS_HELD`, `SENT_TO_BILLER`, `UNKNOWN`). It does not query Student 2 tables.

### Hold, timeout, and retries

After validation and idempotency acquisition, Student 3 asks the wallet port to hold bill plus fee before calling the biller port. Confirmed success captures the hold and records `COMPLETED`. A definitive refusal releases the hold and records `FAILED -> REFUNDED`. A timeout or unrecognized result records `UNKNOWN` and keeps funds held.

Three biller status queries are persisted for 1, 5, and 15 minutes. Retry workers query status only; they never submit the payment a second time. A confirmed status captures the original hold. A refused status releases it. If all queries remain inconclusive, the payment stays `UNKNOWN` with funds held for reconciliation.

### TopUpNet callbacks

`POST /api/v1/payments/callbacks/:billerCode` accepts `x-callback-key` and a biller callback payload. The agreed callback fields are `callbackId`, `billerCode`, `paymentReference` (or `paymentId`), `status` (`SUCCESS` or `FAILED`), optional transaction reference/reason/error code, and `receivedAt`. The payment service claims the callback key/payload and delegates to the biller adapter. Duplicate callbacks are ignored. A callback can resolve only a pending `UNKNOWN` or `SENT_TO_BILLER` payment; it cannot change a terminal result. An ambiguous callback leaves the hold and state unresolved.

The current callback route has no authentication guard. Student 4 must provide and wire callback signature/credential verification before production exposure; the callback key is an idempotency key, not proof of sender identity.

### Event-driven notifications

Payment lifecycle rows in the PostgreSQL outbox drive notification work:

- `COMPLETED` renders the `PAYMENT_COMPLETED` template.
- `FAILED` after funds release renders `PAYMENT_FAILED_REFUNDED` with the failure reason.
- `REJECTED` renders `PAYMENT_REJECTED` with the policy reason.
- `UNKNOWN` can render `PAYMENT_PENDING_UNKNOWN`; it is not presented as a failure.

SMS and push are the Compose defaults (`NOTIFICATION_CHANNELS=SMS,PUSH`); email is supported by the event/channel contract when configured. Notification IDs are deterministic per payment/channel. Duplicate or older events do not reset deliveries. Failed provider calls are retried up to three total attempts, with `NOTIFICATION_RETRY_DELAY_MS` controlling the delay (5,000 ms in Compose). After the third failed attempt the notification is `UNDELIVERED`.

Notification delivery failures never reverse, fail, or update a completed payment or wallet. `ConsoleNotificationDelivery` is a logging stub: it does not contact a real SMS, push, or email provider.

### Student 3 API reference

Base path: `/api/v1/payments`. Swagger UI is available at `/api/docs`. DTO validation uses a global `ValidationPipe` with unknown properties rejected. The standard domain error response contains `type`, `title`, `status`, `detail`, `errorCode`, `path`, and optional `details`.

| Method and path | Inputs | Result and status behavior |
| --- | --- | --- |
| `POST /api/v1/payments` | Required `Idempotency-Key` header. JSON: `customerId`, `walletId`, `inquiryId`, `billReference`, `inputs` object; optional `agentId`, `agentWalletId`. | Payment DTO: `id`, customer/inquiry/key, biller/service, bill/fee/total amounts, `state`, optional reference/failure reason, and logical `httpStatus`. Replayed same request returns the original DTO. Nest currently sends HTTP `201` for this POST; the DTO's `httpStatus` describes the logical outcome (`200`, `202`, or `422`) and is not applied to the HTTP response. Domain errors use their mapped status. |
| `GET /api/v1/payments/:paymentId` | Path payment ID. | Payment DTO; HTTP `200`, or `404` if missing. |
| `POST /api/v1/payments/:paymentId/resolve` | **Admin required.** JSON: `outcome` (`CONFIRMED` or `REFUSED`), optional `billerReference`, optional `reason`. | Resolves only `UNKNOWN` payments, then returns a Payment DTO. Nest POST transport status is `201`; invalid state/outcome is a domain validation error. |
| `POST /api/v1/payments/callbacks/:billerCode` | Required `x-callback-key` header and callback JSON described above. | `{ duplicate: true }`, `{ duplicate: false }` while unresolved, or `{ duplicate: false, payment }` when resolved. Nest POST transport status is `201`; validation/conflict errors are mapped by the domain exception filter. Sender authentication is an outstanding Student 4 integration. |
| `GET /api/v1/payments/admin/retry-config` | Admin required. | Array of three retry delays in minutes; default `[1, 5, 15]`. HTTP `200`. |
| `PUT /api/v1/payments/admin/retry-config` | Admin required. JSON: `{ "delays": [positiveInteger, positiveInteger, positiveInteger] }`. | Updated delay array; exactly three positive integer minute values are required. HTTP `200`; invalid values return `422`. |

The `AdminRoleGuard` accepts `request.user.role === "ADMIN"`. Its `x-user-role: ADMIN` fallback exists only outside production. The manual resolve route was missing this guard and could change wallet funds; Phase 5 adds the same admin guard used by retry configuration. In production, the team's authentication layer must populate `request.user`; Compose's production app image does not enable the development header fallback.

The exception filter maps domain errors such as validation (`422`), forbidden (`403`), not found (`404`), conflict (`409`), and service unavailable (`503`) to JSON problem responses. Invalid DTOs rejected by Nest validation return `400`; unhandled errors return a generic `500`. Notifications have no public REST endpoints; they are processed by the background worker.

### Docker and configuration notes

Compose runs `app`, `db`, and the `electroco`, `aquaco`, and `topupnet` mock billers. Inside the Compose network, use `db:5432`, `electroco:4001`, `aquaco:4002`, and `topupnet:4003`; host browser/API access uses `localhost:3000`. The app waits for the database health check, runs `prisma migrate deploy`, then starts. The app's `/health` route is checked by its health check.

| Environment variable | Compose value/use |
| --- | --- |
| `PORT` | `3000` |
| `DATABASE_URL`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | PostgreSQL at service `db`, port `5432` |
| `ELECTROCO_API_URL` | `http://electroco:4001` |
| `AQUACO_API_URL` | `http://aquaco:4002` |
| `TOPUPNET_API_URL` | `http://topupnet:4003` |
| `ELECTROCO_API_VERSION` | `V1` |
| `PAYMENT_RETRY_POLL_MS` | `1000` ms worker poll interval |
| `NOTIFICATION_POLL_MS` | `1000` ms outbox poll interval |
| `NOTIFICATION_RETRY_DELAY_MS` | `5000` ms between delivery attempts |
| `NOTIFICATION_CHANNELS` | `SMS,PUSH` |

Run the stack from the repository root:

```powershell
docker compose config --quiet
docker compose up --build -d
docker compose ps
Invoke-RestMethod http://localhost:3000/health
```

Open Swagger at `http://localhost:3000/api/docs`. Follow container logs with `docker compose logs -f app`; stop services with `docker compose down` (this keeps the named database volume). Compose does not seed biller/fee/fraud configuration automatically. Seed scripts are development tools and the production app image omits `tsx`; when using them from a Node 22 development environment, connect to the published host database at `localhost:5432`. The app container itself continues to use `db:5432`.

The standard Compose mock billers return normal canned outcomes; they do not simulate the 12-second ElectroCo timeout or a failing SMS provider. The Phase 4 lifecycle test harness uses public-port test doubles for those cases. The test scripts require the Node 22 development/CI environment; the production app image does not contain Jest, TypeScript, or `tsx`.

### Eight-minute team demo script

Use the Compose stack for health/networking and Swagger orientation. Use the lifecycle tests with their public-port test doubles for deterministic edge cases; identify the notification delivery and biller test doubles as stubs during the demo.

| Time | Walkthrough |
| --- | --- |
| 0:00–0:45 | Show the module layout, ports/adapters, Docker services, and healthy `/health` response. |
| 0:45–1:35 | Show Swagger and the `POST /api/v1/payments` request contract, including `Idempotency-Key`. |
| 1:35–2:25 | Explain the state diagram and history; show an invalid edge rejection and a duplicate request returning the original payment. |
| 2:25–3:25 | Show an AquaCo definitive rejection: held funds are released, state history ends `FAILED -> REFUNDED`, and the failure notification contains the reason. |
| 3:25–4:35 | Show the simulated 12-second ElectroCo timeout: `UNKNOWN`, funds still held, and persisted status queries at 1/5/15 minutes with no second charge. |
| 4:35–5:35 | Show duplicate TopUpNet callback delivery: one completion/capture; duplicate or out-of-order callbacks do not change a terminal payment. |
| 5:35–6:35 | Show SMS provider failure across three attempts and `UNDELIVERED`; show payment remains `COMPLETED`. |
| 6:35–7:25 | Show API error mapping, admin-only manual resolution guard, and the current auth/callback provider integration notes. |
| 7:25–8:00 | Summarize results, the checklist below, and remaining team confirmations. |

The timeout and delivery failure demonstrations are test-double scenarios, not built-in behavior of the checked-in mock biller containers.

### December 18, 2026 submission checklist

- [ ] Confirm the latest `develop` changes are included in the Student 3 submission branch.
- [ ] Run `docker compose config --quiet`; build and start the Compose stack; confirm app, database, and mock biller health.
- [ ] Confirm migrations apply cleanly to a fresh PostgreSQL 17 volume and required biller/fee/fraud seed data is present for the demo.
- [ ] Run lint, build, unit, integration, E2E, and coverage checks in the configured Node 22 environment. Confirm the required domain coverage threshold on the final revision.
- [ ] Recheck duplicate request/callback, refusal release, unknown hold/retry, notification retries, complete history, and notification isolation cases.
- [ ] Confirm Student 1's production authentication populates `request.user` for the admin guard and wallet hold/capture/release remain idempotent by payment ID.
- [ ] Confirm with Student 2 the daily usage definition and how concurrent payment attempts are serialized against the daily fraud limit.
- [ ] Confirm with Student 4 callback sender authentication/signature verification, duplicate delivery semantics, and status query behavior.
- [ ] Replace or label all console, biller, SMS, and push stubs in the final demo; do not present test doubles as external provider integrations.
- [ ] Check the README, Swagger routes, demo commands, and prompt log against the final code; confirm no secrets or local-only URLs are committed.

### Phase 5 findings and readiness

Two concrete Phase 1–4 issues were fixed within Student 3 ownership:

1. Payment processing previously sent `dailyUsedAmount: "0"` and included fees in the fraud amount. It now asks `PaymentRepositoryPort` for the UTC-day sum of bill amounts from completed/in-flight payments and passes the bill amount without fees. The query reads only the payment repository's payments model and never queries Student 2 tables.
2. Manual `UNKNOWN` resolution could capture or release funds without an admin guard. `AdminRoleGuard` now protects the endpoint; unit and isolated HTTP tests cover access denial and the nonproduction admin path.

### Phase 5 verification

- `npm run lint -- --no-warn-ignored` passed.
- Targeted unit tests passed: payment orchestration and controller guard (2 suites, 6 tests); UTC aggregation repository cases (2 passed, 2 unrelated cases skipped by the test-name filter).
- Isolated HTTP authorization tests passed (1 suite, 2 tests): requests without an admin role receive `403`, and the local nonproduction admin path reaches the payment service.
- A broader host unit run reached an existing repository test that needs a generated Prisma client and failed with `Prisma.Decimal is not a constructor`. The app-level wallet hard-case E2E suite could not initialize `PrismaService` because the Windows client had not been generated. These environment failures are separate from the focused tests above; run the full suite and build in CI/the Node 22 Linux container after Prisma generation.

Remaining work is team integration: atomic coordination for concurrent daily-limit checks with Student 2, Student 1's production auth identity and idempotent wallet operations, and authenticated callback verification with Student 4. The completed docs and targeted checks are ready for review; full Docker image build and the complete suite should be rerun on the final submission revision because the local Windows Prisma client was not generated and broader host E2E boot was unavailable in this environment.

## Files changed and added across Phases 1–4

### Docker and CI support

- `Dockerfile.dockerignore`, `.env.example`, `docker-compose.yml`, `.github/workflows/ci.yml`.
- Compose uses service names for in-network connections. CI's PostgreSQL test service is isolated on host port `5433`, leaving Compose's regular database on host port `5432`; the workflow validates Compose configuration and cleans up its stack.

### Payment Processing

- Domain: `src/modules/payment-processing/domain/payment.entity.ts`, `payment-state.enum.ts`, `payment-state.pattern.ts`, `payment-state.ts`, `idempotency.entity.ts`.
- Application: `src/modules/payment-processing/application/index.ts`, `payment.port.ts`, `payment.repository.port.ts`, `payment-event-publisher.port.ts`, `payment.service.ts`, `payment-retry.worker.ts`.
- Infrastructure and wiring: `src/modules/payment-processing/infrastructure/prisma-payment.repository.ts`, `stub-payment-event-publisher.ts`, `payment-processing.module.ts`.
- Tests: `tests/unit/payment-processing/` and `tests/integration/payment-processing/`, including payment service, state, history, retry schedule, lifecycle, and module integration cases.

### Notifications

- Domain: `src/modules/notifications/domain/message-templates.ts`.
- Application: `src/modules/notifications/application/notification.port.ts`, `notification.service.ts`, `notification.worker.ts`, `index.ts`.
- Infrastructure and wiring: `src/modules/notifications/infrastructure/prisma-notification.repository.ts`, `console-notification-delivery.ts`, `index.ts`, `notifications.module.ts`.
- Tests: `tests/unit/notifications/`, including notification service and repository behavior.

## Phase 5 files and findings

- Consolidated the full Phase 5 payment lifecycle/API reference, Docker setup, demo script, and December 18 checklist into the Phase 5 section above.
- Added `docs/patterns/state-payment-processing.md` as the State pattern catalogue entry.
- Updated `README.md` with Student 3 endpoints, Docker startup/configuration, and links to the detailed docs; updated `docs/prompt-log.md` with the model handoff, prompt records, and rejected/fixed suggestions.
- Fixed Student 3's fraud context to use the UTC-day bill-only total from `PaymentRepositoryPort` rather than a constant zero and a fee-inclusive amount. Added the aggregate in `PrismaPaymentRepository`.
- Added `AdminRoleGuard` to manual `UNKNOWN` payment resolution because it can capture or release held funds. Added focused guard tests.

## Remaining integration assumptions

- The Compose stack has no external broker. Notifications use the PostgreSQL outbox and an API-container worker; direct event publishing remains an in-memory stub.
- `ConsoleNotificationDelivery` logs messages and acts as a provider stub. Production provider adapters, credentials, and customer contact/address resolution remain outstanding; current recipients are customer IDs.
- Student 4's webhook ingress must call `handleBillerCallback` or deliver the shared callback event to its consumer.
- Daily fraud usage is now calculated from Student 3's payment rows without reading Student 2 tables. However, separate concurrent requests can still observe the same pre-payment daily total; agree with Student 2 on atomic coordination/reservation before relying on the daily cap under concurrent load.
- The admin guard requires Student 1's production authentication layer to set `request.user`; the nonproduction `x-user-role` fallback is disabled in the production Docker image.
- The biller callback route still needs sender authentication/signature verification from Student 4; `x-callback-key` only deduplicates callbacks.
- Concurrent callback safety depends on Student 1's wallet operations being idempotent by payment ID. If they are not, an atomic callback-claim contract is needed.

## Docker verification commands

Run project commands from the repository root with Docker Compose. The application container talks to PostgreSQL at `db:5432`; host tools use the published host port. The production app image omits development test dependencies, so unit, integration, coverage, and lint scripts must run in the Node 22 CI/test environment with a healthy Compose database.

```powershell
docker compose config --quiet
docker compose up -d db
docker compose build app
```

For a clean database-backed test run, start the configured database and run the repository's test, coverage, and lint scripts in the Node 22 test environment with `DATABASE_URL` pointing to `db:5432` from a container (or the published port from the host). CI maps its PostgreSQL test service to host port `5433`. The exact results depend on the current branch revision and generated Prisma client.



Student 3 Phase 5: Architecture, API, Demo, and Submission

This document records the Phase 5 handoff for Student 3's Payment Processing and Notifications work. The final submission deadline is December 18, 2026. The State pattern catalogue entry is in [state-payment-processing.md](patterns/state-payment-processing.md); AI prompts and rejected or corrected suggestions are recorded in [prompt-log.md](prompt-log.md).

## Architecture and ownership

PayLink is a NestJS modular monolith. Student 3 uses ports and adapters inside `src/modules/payment-processing/` and `src/modules/notifications/`:

- Payment domain: payment entity, eight states, state handlers, transition rules, and idempotency data.
- Payment application: orchestration through public ports for Student 1's wallet, Student 2's biller catalog/fees/fraud services, and Student 4's biller gateway.
- Payment infrastructure: Prisma repository, payment history/outbox persistence, and the Phase 1 in-memory event publisher stub.
- Notification domain/application/infrastructure: message templates, outbox worker, notification repository, and delivery adapter.

The payment flow reads biller data only through `BILLER_CATALOG_SERVICE`, calculates fees through `FEE_CALCULATOR`, and asks `FRAUD_CHECKER` for a policy decision. Student 3 does not access Student 2's tables. Decimal values use the shared `Money` value object. Notification processing consumes payment lifecycle events and writes notification data; it has no wallet or payment mutation dependency.

The current event path uses PostgreSQL outbox polling. Docker Compose does not include RabbitMQ or Kafka. `StubPaymentEventPublisher` remains a stub for direct publication, while the repository persists lifecycle outbox rows for notification consumption.

## Payment lifecycle

### States and valid transitions

| State | Valid next state(s) | Meaning |
| --- | --- | --- |
| `INITIATED` | `FUNDS_HELD`, `REJECTED` | Request recorded; funds can be reserved or policy can reject it. |
| `FUNDS_HELD` | `SENT_TO_BILLER` | Total amount is reserved before submission. |
| `SENT_TO_BILLER` | `COMPLETED`, `FAILED`, `UNKNOWN` | Biller confirms, definitively refuses, or returns an ambiguous outcome. |
| `UNKNOWN` | `COMPLETED`, `FAILED` | Later query/callback confirms or refuses the original request. |
| `FAILED` | `REFUNDED` | Held funds are released after definitive failure. |
| `COMPLETED` | none | Terminal success. |
| `REJECTED` | none | Terminal policy/input rejection before biller submission. |
| `REFUNDED` | none | Terminal failure after held funds are released. |

Invalid examples include `UNKNOWN -> REFUNDED`, `COMPLETED -> FAILED`, and `REJECTED -> FUNDS_HELD`. State history records prior and next states, cause, actor, and time. See the [State pattern catalogue entry](patterns/state-payment-processing.md) and [payment state diagram](design/payment-state.mmd).

### Request validation and idempotency

Before a wallet hold, payment processing checks the inquiry, customer/reference match, inquiry expiry, biller input schema, fees, and fraud policy. It then acquires an idempotency record scoped by customer and `Idempotency-Key`, using a request hash:

- Same customer, key, and payload: return the saved/original result; do not hold or charge twice.
- Same customer and key with different payload: return a conflict.
- Matching key still in `PROCESSING`: return a conflict indicating the original request is running.

The amount submitted to fraud evaluation is the bill amount excluding fee. Daily usage is calculated from the Student 3 payment repository as the UTC-day sum of bill amounts for `COMPLETED` and in-flight states (`INITIATED`, `FUNDS_HELD`, `SENT_TO_BILLER`, `UNKNOWN`). It does not query Student 2 tables.

### Hold, timeout, and retries

After validation and idempotency acquisition, Student 3 asks the wallet port to hold bill plus fee before calling the biller port. Confirmed success captures the hold and records `COMPLETED`. A definitive refusal releases the hold and records `FAILED -> REFUNDED`. A timeout or unrecognized result records `UNKNOWN` and keeps funds held.

Three biller status queries are persisted for 1, 5, and 15 minutes. Retry workers query status only; they never submit the payment a second time. A confirmed status captures the original hold. A refused status releases it. If all queries remain inconclusive, the payment stays `UNKNOWN` with funds held for reconciliation.

### TopUpNet callbacks

`POST /api/v1/payments/callbacks/:billerCode` accepts `x-callback-key` and a biller callback payload. The agreed callback fields are `callbackId`, `billerCode`, `paymentReference` (or `paymentId`), `status` (`SUCCESS` or `FAILED`), optional transaction reference/reason/error code, and `receivedAt`. The payment service claims the callback key/payload and delegates to the biller adapter. Duplicate callbacks are ignored. A callback can resolve only a pending `UNKNOWN` or `SENT_TO_BILLER` payment; it cannot change a terminal result. An ambiguous callback leaves the hold and state unresolved.

The current callback route has no authentication guard. Student 4 must provide and wire callback signature/credential verification before production exposure; the callback key is an idempotency key, not proof of sender identity.

## Event-driven notifications

Payment lifecycle rows in the PostgreSQL outbox drive notification work:

- `COMPLETED` renders the `PAYMENT_COMPLETED` template.
- `FAILED` after funds release renders `PAYMENT_FAILED_REFUNDED` with the failure reason.
- `REJECTED` renders `PAYMENT_REJECTED` with the policy reason.
- `UNKNOWN` can render `PAYMENT_PENDING_UNKNOWN`; it is not presented as a failure.

SMS and push are the Compose defaults (`NOTIFICATION_CHANNELS=SMS,PUSH`); email is supported by the event/channel contract when configured. Notification IDs are deterministic per payment/channel. Duplicate or older events do not reset deliveries. Failed provider calls are retried up to three total attempts, with `NOTIFICATION_RETRY_DELAY_MS` controlling the delay (5,000 ms in Compose). After the third failed attempt the notification is `UNDELIVERED`.

Notification delivery failures never reverse, fail, or update a completed payment or wallet. `ConsoleNotificationDelivery` is a logging stub: it does not contact a real SMS, push, or email provider.

## Student 3 API reference

Base path: `/api/v1/payments`. Swagger UI is available at `/api/docs`. DTO validation uses a global `ValidationPipe` with unknown properties rejected. The standard domain error response contains `type`, `title`, `status`, `detail`, `errorCode`, `path`, and optional `details`.

| Method and path | Inputs | Result and status behavior |
| --- | --- | --- |
| `POST /api/v1/payments` | Required `Idempotency-Key` header. JSON: `customerId`, `walletId`, `inquiryId`, `billReference`, `inputs` object; optional `agentId`, `agentWalletId`. | Payment DTO: `id`, customer/inquiry/key, biller/service, bill/fee/total amounts, `state`, optional reference/failure reason, and logical `httpStatus`. Replayed same request returns the original DTO. Nest currently sends HTTP `201` for this POST; the DTO's `httpStatus` describes the logical outcome (`200`, `202`, or `422`) and is not applied to the HTTP response. Domain errors use their mapped status. |
| `GET /api/v1/payments/:paymentId` | Path payment ID. | Payment DTO; HTTP `200`, or `404` if missing. |
| `POST /api/v1/payments/:paymentId/resolve` | **Admin required.** JSON: `outcome` (`CONFIRMED` or `REFUSED`), optional `billerReference`, optional `reason`. | Resolves only `UNKNOWN` payments, then returns a Payment DTO. Nest POST transport status is `201`; invalid state/outcome is a domain validation error. |
| `POST /api/v1/payments/callbacks/:billerCode` | Required `x-callback-key` header and callback JSON described above. | `{ duplicate: true }`, `{ duplicate: false }` while unresolved, or `{ duplicate: false, payment }` when resolved. Nest POST transport status is `201`; validation/conflict errors are mapped by the domain exception filter. Sender authentication is an outstanding Student 4 integration. |
| `GET /api/v1/payments/admin/retry-config` | Admin required. | Array of three retry delays in minutes; default `[1, 5, 15]`. HTTP `200`. |
| `PUT /api/v1/payments/admin/retry-config` | Admin required. JSON: `{ "delays": [positiveInteger, positiveInteger, positiveInteger] }`. | Updated delay array; exactly three positive integer minute values are required. HTTP `200`; invalid values return `422`. |

The `AdminRoleGuard` accepts `request.user.role === "ADMIN"`. Its `x-user-role: ADMIN` fallback exists only outside production. The manual resolve route was missing this guard and could change wallet funds; Phase 5 adds the same admin guard used by retry configuration. In production, the team's authentication layer must populate `request.user`; Compose's production app image does not enable the development header fallback.

The exception filter maps domain errors such as validation (`422`), forbidden (`403`), not found (`404`), conflict (`409`), and service unavailable (`503`) to JSON problem responses. Invalid DTOs rejected by Nest validation return `400`; unhandled errors return a generic `500`. Notifications have no public REST endpoints; they are processed by the background worker.

## Docker and configuration notes

Compose runs `app`, `db`, and the `electroco`, `aquaco`, and `topupnet` mock billers. Inside the Compose network, use `db:5432`, `electroco:4001`, `aquaco:4002`, and `topupnet:4003`; host browser/API access uses `localhost:3000`. The app waits for the database health check, runs `prisma migrate deploy`, then starts. The app's `/health` route is checked by its health check.

| Environment variable | Compose value/use |
| --- | --- |
| `PORT` | `3000` |
| `DATABASE_URL`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | PostgreSQL at service `db`, port `5432` |
| `ELECTROCO_API_URL` | `http://electroco:4001` |
| `AQUACO_API_URL` | `http://aquaco:4002` |
| `TOPUPNET_API_URL` | `http://topupnet:4003` |
| `ELECTROCO_API_VERSION` | `V1` |
| `PAYMENT_RETRY_POLL_MS` | `1000` ms worker poll interval |
| `NOTIFICATION_POLL_MS` | `1000` ms outbox poll interval |
| `NOTIFICATION_RETRY_DELAY_MS` | `5000` ms between delivery attempts |
| `NOTIFICATION_CHANNELS` | `SMS,PUSH` |

Run the stack from the repository root:

```powershell
docker compose config --quiet
docker compose up --build -d
docker compose ps
Invoke-RestMethod http://localhost:3000/health
```

Open Swagger at `http://localhost:3000/api/docs`. Follow container logs with `docker compose logs -f app`; stop services with `docker compose down` (this keeps the named database volume). Compose does not seed biller/fee/fraud configuration automatically. Seed scripts are development tools and the production app image omits `tsx`; when using them from a Node 22 development environment, connect to the published host database at `localhost:5432`. The app container itself continues to use `db:5432`.

The standard Compose mock billers return normal canned outcomes; they do not simulate the 12-second ElectroCo timeout or a failing SMS provider. The Phase 4 lifecycle test harness uses public-port test doubles for those cases. The test scripts require the Node 22 development/CI environment; the production app image does not contain Jest, TypeScript, or `tsx`.

## Eight-minute team demo script

Use the Compose stack for health/networking and Swagger orientation. Use the lifecycle tests with their public-port test doubles for deterministic edge cases; identify the notification delivery and biller test doubles as stubs during the demo.

| Time | Walkthrough |
| --- | --- |
| 0:00–0:45 | Show the module layout, ports/adapters, Docker services, and healthy `/health` response. |
| 0:45–1:35 | Show Swagger and the `POST /api/v1/payments` request contract, including `Idempotency-Key`. |
| 1:35–2:25 | Explain the state diagram and history; show an invalid edge rejection and a duplicate request returning the original payment. |
| 2:25–3:25 | Show an AquaCo definitive rejection: held funds are released, state history ends `FAILED -> REFUNDED`, and the failure notification contains the reason. |
| 3:25–4:35 | Show the simulated 12-second ElectroCo timeout: `UNKNOWN`, funds still held, and persisted status queries at 1/5/15 minutes with no second charge. |
| 4:35–5:35 | Show duplicate TopUpNet callback delivery: one completion/capture; duplicate or out-of-order callbacks do not change a terminal payment. |
| 5:35–6:35 | Show SMS provider failure across three attempts and `UNDELIVERED`; show payment remains `COMPLETED`. |
| 6:35–7:25 | Show API error mapping, admin-only manual resolution guard, and the current auth/callback provider integration notes. |
| 7:25–8:00 | Summarize results, the checklist below, and remaining team confirmations. |

The timeout and delivery failure demonstrations are test-double scenarios, not built-in behavior of the checked-in mock biller containers.

## December 18, 2026 submission checklist

- [ ] Confirm the latest `develop` changes are included in the Student 3 submission branch.
- [ ] Run `docker compose config --quiet`; build and start the Compose stack; confirm app, database, and mock biller health.
- [ ] Confirm migrations apply cleanly to a fresh PostgreSQL 17 volume and required biller/fee/fraud seed data is present for the demo.
- [ ] Run lint, build, unit, integration, E2E, and coverage checks in the configured Node 22 environment. Confirm the required domain coverage threshold on the final revision.
- [ ] Recheck duplicate request/callback, refusal release, unknown hold/retry, notification retries, complete history, and notification isolation cases.
- [ ] Confirm Student 1's production authentication populates `request.user` for the admin guard and wallet hold/capture/release remain idempotent by payment ID.
- [ ] Confirm with Student 2 the daily usage definition and how concurrent payment attempts are serialized against the daily fraud limit.
- [ ] Confirm with Student 4 callback sender authentication/signature verification, duplicate delivery semantics, and status query behavior.
- [ ] Replace or label all console, biller, SMS, and push stubs in the final demo; do not present test doubles as external provider integrations.
- [ ] Check the README, Swagger routes, demo commands, and prompt log against the final code; confirm no secrets or local-only URLs are committed.

## Phase 5 findings and readiness

Two concrete Phase 1–4 issues were fixed within Student 3 ownership:

1. Payment processing previously sent `dailyUsedAmount: "0"` and included fees in the fraud amount. It now asks `PaymentRepositoryPort` for the UTC-day sum of bill amounts from completed/in-flight payments and passes the bill amount without fees. The query reads only the payment repository's payments model and never queries Student 2 tables.
2. Manual `UNKNOWN` resolution could capture or release funds without an admin guard. `AdminRoleGuard` now protects the endpoint; unit and isolated HTTP tests cover access denial and the nonproduction admin path.

### Phase 5 verification

- `npm run lint -- --no-warn-ignored` passed.
- Targeted unit tests passed: payment orchestration and controller guard (2 suites, 6 tests); UTC aggregation repository cases (2 passed, 2 unrelated cases skipped by the test-name filter).
- Isolated HTTP authorization tests passed (1 suite, 2 tests): requests without an admin role receive `403`, and the local nonproduction admin path reaches the payment service.
- A broader host unit run reached an existing repository test that needs a generated Prisma client and failed with `Prisma.Decimal is not a constructor`. The app-level wallet hard-case E2E suite could not initialize `PrismaService` because the Windows client had not been generated. These environment failures are separate from the focused tests above; run the full suite and build in CI/the Node 22 Linux container after Prisma generation.

Remaining work is team integration: atomic coordination for concurrent daily-limit checks with Student 2, Student 1's production auth identity and idempotent wallet operations, and authenticated callback verification with Student 4. The completed docs and targeted checks are ready for review; full Docker image build and the complete suite should be rerun on the final submission revision because the local Windows Prisma client was not generated and broader host E2E boot was unavailable in this environment.