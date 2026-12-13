# Student 3: Payment Processing and Notifications

Implementation record for Phases 1–4 of PayLink Phase 2. Phase 5 is outside this work. This document combines the architecture, design patterns, phase deliverables, test coverage, and remaining integrations in one place.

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
- The Windows host Prisma client was not generated successfully because the required engine download was unavailable. The Alpine Docker image build was also attempted, but dependency installation stalled at `npm ci`; therefore a completed Docker image build was not verified. The integration tests were run against a fresh Compose PostgreSQL database using the `db` service hostname.
- `git diff --check` passed during branch reconciliation. Test results above refer to their recorded revisions; rerun CI on the merged `develop` tip for the definitive current result.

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

## Remaining integration assumptions

- The Compose stack has no external broker. Notifications use the PostgreSQL outbox and an API-container worker; direct event publishing remains an in-memory stub.
- `ConsoleNotificationDelivery` logs messages and acts as a provider stub. Production provider adapters, credentials, and customer contact/address resolution remain outstanding; current recipients are customer IDs.
- Student 4's webhook ingress must call `handleBillerCallback` or deliver the shared callback event to its consumer.
- The fraud port requires `dailyUsedAmount` but exposes no public port to retrieve it. The current call passes `"0"`; Student 2 should confirm the fraud implementation obtains cumulative usage independently or agree on a public contract.
- Concurrent callback safety depends on Student 1's wallet operations being idempotent by payment ID. If they are not, an atomic callback-claim contract is needed.

## Docker verification commands

Run project commands from the repository root with Docker Compose. The application container talks to PostgreSQL at `db:5432`; host tools use the published host port. The production app image omits development test dependencies, so unit, integration, coverage, and lint scripts must run in the Node 22 CI/test environment with a healthy Compose database.

```powershell
docker compose config --quiet
docker compose up -d db
docker compose build app
```

For a clean database-backed test run, start the configured database and run the repository's test, coverage, and lint scripts in the Node 22 test environment with `DATABASE_URL` pointing to `db:5432` from a container (or the published port from the host). CI maps its PostgreSQL test service to host port `5433`. The exact results depend on the current branch revision and generated Prisma client.
