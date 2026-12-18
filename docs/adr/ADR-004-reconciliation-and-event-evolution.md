# ADR-004: Reconciliation and Event Evolution

## Status

Accepted

## Context

Payment completion, failure, and refund facts must trigger notifications. Settlement files may arrive later and resolve payments still marked `Unknown`.

## Decision

Use a dual-reliability event-driven architecture: a PostgreSQL transactional outbox inside `payment-processing` paired with an AMQP 0-9-1 topic exchange (`paylink.events` via RabbitMQ in `docker-compose.yml`, falling back to `InMemoryMessageBroker` when `RABBITMQ_URL` is unset).

The Notifications module:

- Subscribes to `notifications.payment-events` (`payment.#`) via `BrokerNotificationConsumer` (`MessageBrokerPort`) for low-latency event consumption.
- Polls pending payment outbox events as a durable safety net (`NotificationWorker`).
- Creates idempotent notification records, retries delivery up to three attempts, and marks the final failed notification as undelivered.

The Reconciliation module:

- Subscribes to `reconciliation.payment-events` (`payment.#`) via `BrokerReconciliationConsumer` with idempotent `eventId` deduplication to track terminal and `Unknown` payment facts.
- Imports nightly settlement files, matches biller reference, amount, and status, and reports matched, PayLink-only, biller-only, amount mismatch, and status mismatch records.
- Calls only the public `PaymentService` contract to resolve `Unknown` payments.

A confirmed settlement may produce `Completed`. A definitive refusal or no-payment result may produce `Failed`, then `Refunded`. An absence of evidence is never a refund signal.

## Alternatives

### Direct notification calls from Payment Processing

Pros:
- Lower latency.
- Fewer moving parts.

Cons:
- Notification failure can roll back or falsely affect payment completion.
- Delivery is not durable.

Rejected.

### Pure in-process polling without broker

Pros:
- Fewer moving parts in local single-process mode.

Cons:
- Tighter polling latency and no independent consumer queue isolation for Notifications and Reconciliation.

Superseded in Phase 2 by wiring `RabbitMqMessageBroker` in `docker-compose.yml` alongside the PostgreSQL outbox.

### Exporting settlement rows directly to Notifications

Pros:
- Simple reconciliation implementation.

Cons:
- Cross-module table coupling.
- Violates data ownership.

Rejected.

## Consequences

- Payment facts are committed before notification scheduling.
- Notifications survive application restarts through durable outbox records.
- Reconciliation resolution is evidence-based.
- Notifications and Reconciliation consume `paylink.events` asynchronously over RabbitMQ in Docker Compose while unit/E2E tests run cleanly with `InMemoryMessageBroker`.
- The PostgreSQL outbox remains intact as a durable fallback if broker delivery is interrupted.
