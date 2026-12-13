# Student 3: Payment Processing and Notifications

This document summarizes the architecture, design patterns, and branch changes for Student 3's payment processing and notifications work in PayLink Phase 2 (Phases 1–4).

## Architecture and module boundaries

PayLink is a NestJS modular monolith. Business capabilities are separated into Nest modules, and the payment and notification modules use a ports-and-adapters (hexagonal) structure:

- `src/modules/payment-processing/domain/` owns payment entities, state values, transitions, and idempotency rules.
- `src/modules/payment-processing/application/` coordinates use cases through application ports.
- `src/modules/payment-processing/infrastructure/` adapts persistence and event publishing.
- `src/modules/notifications/domain/` owns reusable notification templates.
- `src/modules/notifications/application/` consumes lifecycle outcomes through a notification service and worker.
- `src/modules/notifications/infrastructure/` adapts notification persistence and message delivery.

`PaymentProcessingModule` composes the Student 3 use cases with public Nest module/port contracts for the wallet, biller catalog, fee calculator, fraud checker, and biller gateway. Student 3 does not reach into those modules' internal domain or infrastructure folders. `NotificationsModule` depends on its own repository and delivery ports; it does not call payment or wallet mutation APIs. Both modules use the shared database module for persistence.

The accepted project architecture is recorded in [ADR-001: Modular Monolith](adr/ADR-001-modular-monolith.md). Student 3's modules keep business coordination in application services and isolate persistence/provider details behind ports and adapters.

## Design patterns and reliability choices

### State pattern

Payment state behavior is represented by the state handler contract in `payment-state.pattern.ts`. Each state declares allowed next states; invalid transitions raise `InvalidPaymentStateTransitionError`. The payment entity and repository record state changes and history. The states include the in-progress, unknown, completed, rejected, failed, and refunded outcomes used by the payment flow.

### Idempotency

Payment requests use a customer-scoped idempotency key and payload hash. A replay with the same payload returns its saved result; reuse with a different payload is a conflict. The repository acquisition protects concurrent requests from repeating a wallet hold or biller charge. Biller callbacks use callback IDs and payload hashes so duplicate callbacks do not resolve a payment twice.

### Outbox and event-driven notifications

Payment lifecycle changes persist event records alongside payment changes. Notification workers process the canonical lifecycle outcomes from the PostgreSQL outbox, in creation order, and persist notification work before acknowledging an outbox item. The current event transport is database polling; the project does not configure RabbitMQ or Kafka. The direct payment publisher remains a stub adapter.

### Retry workers and delayed outcome handling

An ambiguous biller result becomes `UNKNOWN`, leaving the wallet hold in place. Persisted status queries are scheduled for 1, 5, and 15 minutes. The worker queries biller status and does not submit a second charge. Definitive outcomes capture or release the hold and write the corresponding state history and event.

Notification delivery is separately retried up to three attempts. Exhausted delivery is recorded as `UNDELIVERED`. Notifications can fail independently: their worker writes notification records only and has no payment-state or wallet mutation dependency.

### Templates and adapters

Success, failure, and rejection messages are rendered from reusable templates. SMS and push are the configured default channels; email can be enabled through `NOTIFICATION_CHANNELS`. `ConsoleNotificationDelivery` is currently a provider stub rather than an external vendor adapter.

## Current branch delta against `develop`

At the start of this documentation update, the `youssef-branch`-only source and test changes compared with `develop` were:

### Changed

- `src/modules/notifications/application/notification.service.ts` — notification event mapping and handling.
- `tests/unit/notifications/notification-service.test.ts` — notification service cases.
- `docs/phase2-final-summary.md` — implementation and verification summary.

### Added

- `tests/integration/payment-processing/payment-lifecycle.integration.test.ts` — payment and notification lifecycle scenarios using public-port test doubles.
- `tests/unit/payment-processing/payment-history.repository.test.ts` — payment history and outbox persistence cases.
- `tests/unit/payment-processing/payment-retry-schedule.test.ts` — persisted 1/5/15-minute retry schedule cases.
- `docs/student3-architecture-and-changes.md` — this architecture and change summary.

These are the branch-delta files to review during reconciliation. The existing Phase 2 summary also records the broader Phase 1–4 Student 3 implementation inventory and integration assumptions.

## Student 3 implementation file map

### Payment Processing

- Domain: `payment.entity.ts`, `payment-state.enum.ts`, `payment-state.pattern.ts`, `payment-state.ts`, `idempotency.entity.ts`.
- Application: `payment.service.ts`, `payment.port.ts`, `payment.repository.port.ts`, `payment-event-publisher.port.ts`, `payment-retry.worker.ts`.
- Infrastructure and wiring: `prisma-payment.repository.ts`, `stub-payment-event-publisher.ts`, `payment-processing.module.ts`.
- Tests: unit tests under `tests/unit/payment-processing/` and lifecycle/module integration tests under `tests/integration/payment-processing/`.

### Notifications

- Domain: `message-templates.ts`.
- Application: `notification.port.ts`, `notification.service.ts`, `notification.worker.ts`.
- Infrastructure and wiring: `prisma-notification.repository.ts`, `console-notification-delivery.ts`, `notifications.module.ts`.
- Tests: unit tests under `tests/unit/notifications/` and the combined payment lifecycle integration test.

## Integration assumptions

- Wallet, biller catalog, fee, fraud, and biller operations are accessed through their agreed public ports. Student 3 does not query Student 2-owned tables.
- The notification provider currently logs deliveries through a console stub; production SMS, push, or email credentials and adapters are not included.
- Payment lifecycle notifications use the PostgreSQL outbox polling path. A broker transport is not configured in Docker Compose.
- The Student 4 callback ingress must call the payment callback use case or deliver the agreed callback event.
- Full implementation details, verification status, and known cross-student dependencies are listed in [the Phase 2 final summary](phase2-final-summary.md).
