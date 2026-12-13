# PayLink Phase 2 — Final Implementation & Verification Summary (Phases 1–4)

Date: 2026-12-13

## Scope

Completed the Phase 1 Docker catch-up, Student 3 Phase 2 payment orchestration, Phase 3 notifications, and Phase 4 automated payment/notification verification. Phase 5 was not started.

## Changes

- Changed the container database hostname in `.env.example` from `localhost` to `db`; added `PAYMENT_RETRY_POLL_MS=1000` to the API service in `docker-compose.yml`.
- Added `Dockerfile.dockerignore` with `.env*`, generated artifacts, and local tooling exclusions. Docker ignores the legacy uppercase `.Dockerignore`; the Dockerfile-specific ignore reduced the build context from over 370 MB to under 1 MB.
- Updated `PaymentServiceImpl` to validate inquiries and biller inputs through `BILLER_CATALOG_SERVICE`, calculate fees through `FEE_CALCULATOR`, and evaluate fraud through `FRAUD_CHECKER`. Validation/policy checks run before payment idempotency is acquired.
- Kept same-payload payment retries idempotent, conflicting key reuse as a conflict, and concurrent in-progress requests protected from a second wallet hold or biller call.
- Held total funds through the Student 1 wallet port before calling the Student 4 biller port. Confirmed success captures funds and publishes `payment.completed`; confirmed refusal releases funds, records `FAILED` then `REFUNDED`, and publishes `payment.failed`.
- Treat thrown or unknown biller outcomes as `UNKNOWN` and keep funds held. Three persisted retry attempts are scheduled at 1, 5, and 15 minutes. A worker within the API container queries biller status only; it does not resubmit payment. Unresolved payments remain `UNKNOWN` with held funds for reconciliation.
- Added `handleBillerCallback` for Student 4’s shared callback payload. Callback IDs are deduplicated through the existing idempotency table; mismatched IDs/billers fail validation, and already-terminal payments are not changed.
- Retained state-history and outbox writes in the Student 3 Prisma repository. The event publisher remains the Phase 1 in-memory stub; state transitions also write the existing outbox records.
- Added unit tests for invalid-input rejection before charging and completed-payment replay.

## Phase 3 — Notifications

- Added the Student 3 `NotificationsModule`, imported by `PaymentProcessingModule`, with an application service, repository port/adapter, worker, reusable templates, and a delivery port/provider stub.
- Notifications consume canonical payment lifecycle event names from the existing PostgreSQL transactional outbox. The repository now writes canonical event types and enough payment outcome data for `COMPLETED`, `FAILED`, and `REJECTED` processing; rejected payment creation now atomically records the payment, history, and outbox event.
- Successful payments notify through configured SMS and push channels. Email is available when included in `NOTIFICATION_CHANNELS`. Definitive failure events are emitted after funds are released and use a failure/refund message with the reason; policy rejections use a separate rejected template. `UNKNOWN` is not reported as failure.
- Notification IDs are deterministic per payment/channel. The log row stores event time; duplicate events do not reset deliveries, and older outcomes are ignored. Outbox items are polled in creation order and marked published only after notification work is persisted.
- Provider attempts are counted in `notification_logs`. Failed sends retry after `NOTIFICATION_RETRY_DELAY_MS` (5 seconds by default); after the third failed attempt they become `UNDELIVERED`. Delivery is claimed with an optimistic database update to avoid simultaneous duplicate attempts from multiple API replicas.
- Notification code only writes notification logs and consumes outbox rows. It has no payment service dependency and never updates payment state or wallet records.

## Phase 4 — Payment and notification lifecycle tests

- Added `tests/integration/payment-processing/payment-lifecycle.integration.test.ts` to exercise the payment service and notification service together through the agreed wallet, catalog, fee, fraud, and biller ports. Port test doubles avoid imports into other students' internal folders.
- Covered duplicate payment requests, a simulated 12-second ElectroCo timeout with held funds, AquaCo refusal and failure SMS, three failed SMS deliveries ending as `UNDELIVERED`, duplicate TopUpNet success callbacks, and unknown-state queries that never resubmit or release held funds.
- Added `tests/unit/payment-processing/payment-retry-schedule.test.ts` to verify persisted retry times at 1, 5, and 15 minutes, and `payment-history.repository.test.ts` to verify state-history and outbox rows for each valid payment transition. Existing state-machine tests cover invalid transitions.
- Fixed the failed-payment notification mapper to use the agreed `failureReason` event field instead of reading a nonexistent `reason` field.

## CI integration

- Brought the Docker/Compose image build and application health smoke checks from `origin/main` into the `develop` workflow.
- Mapped the workflow's PostgreSQL test service to host port `5433` and updated `DB_PORT`/`DATABASE_URL` for tests. Compose can then publish its own database on host port `5432` during the final stack smoke check without a bind conflict.
- Added Compose configuration validation and unconditional stack cleanup.

## Files changed

- Docker/CI configuration: `Dockerfile.dockerignore`, `.env.example`, `docker-compose.yml`, `.github/workflows/ci.yml`
- Payment Processing: `src/modules/payment-processing/application/index.ts`, `payment.port.ts`, `payment.repository.port.ts`, `payment.service.ts`, new `payment-retry.worker.ts`, `src/modules/payment-processing/infrastructure/prisma-payment.repository.ts`, `payment-processing.module.ts`
- Notifications: `src/modules/notifications/domain/message-templates.ts`, `application/notification.port.ts`, `notification.service.ts`, `notification.worker.ts`, `application/index.ts`, `infrastructure/prisma-notification.repository.ts`, `console-notification-delivery.ts`, `infrastructure/index.ts`, `notifications.module.ts`
- Tests: `tests/unit/payment-processing/payment-service.test.ts`, `tests/unit/notifications/notification-service.test.ts`, `tests/unit/notifications/notification-repository.test.ts`

## Verification and remaining integration work

- `docker compose config --quiet` passed; `docker compose ps --all` showed no running containers; `git diff --check` passed.
- `develop` had no unresolved merge entries. Its CI workflow was missing the Docker smoke-test steps present on `origin/main`; those steps are now included, with the CI PostgreSQL service isolated on port `5433`.
- Docker recognized `Dockerfile.dockerignore` and reported the reduced context. The full API image build stalled during `npm ci` and was stopped before any container started.
- In a Node 22 Alpine container with the workspace mounted, `tsc --noEmit` completed and all unit tests passed: 23 suites, 108 tests. ESLint also completed without reported errors. These checks did not start the application or require database/broker containers.
- Phase 4 verification used PostgreSQL 17 from `docker compose` (`db` service, healthy on host port 5432), with the two checked-in migrations applied. Jest and ESLint ran in the host test runner against Compose's published database port, matching the repository's CI service topology; the application container image omits test dependencies. `npm run test:cov -- --silent` passed all 36 suites and 151 tests; total line coverage was 77.73%, aggregate module-domain coverage was 86.59% lines and 81.76% branches, and Student 3 payment/notification domain coverage was 100% lines and 76.92% branches. `npm run lint` passed.
- The lifecycle integration harness uses in-memory repository and provider test doubles; the retry/history repository unit tests mock Prisma calls. The full suite also ran the existing PostgreSQL-backed integration and E2E suites against the Compose database.
- Compose still has no external broker. Phase 3 uses the existing PostgreSQL outbox as the event source and the API-container notification worker; no RabbitMQ/Kafka transport was added. The event publisher remains an in-memory stub for direct published events.
- `ConsoleNotificationDelivery` is a provider stub, not an SMS/push/email vendor integration. It logs rendered messages and treats them as delivered. Real credentials/adapters and customer contact/address resolution remain integration work; current recipients are customer IDs.
- Student 4 webhook ingress must call `handleBillerCallback` or deliver the shared callback event to a consumer.
- The fraud port requires `dailyUsedAmount` but exposes no port to retrieve it. The current call passes `"0"`; Student 2 should confirm the fraud implementation obtains cumulative usage independently or agree on a public contract.
- Concurrent callback safety depends on Student 1’s wallet operations being idempotent by payment ID. If they are not, an atomic callback-claim contract is needed before production concurrency guarantees can be made.
- The full multi-stage API image build remains unverified because dependency installation stalls at `npm ci`; unit/compile/lint checks did pass in the standalone Node container.

When registry access is available, rebuild and verify inside Compose with:

```powershell
docker compose build app
docker compose run --rm --no-deps app npm run build
docker compose run --rm --no-deps app npm run test:unit
```
