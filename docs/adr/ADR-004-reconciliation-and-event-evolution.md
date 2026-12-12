# ADR-004: Reconciliation and Event Evolution

## Status

Accepted

## Context

Payment completion, failure, and refund facts must trigger notifications. Settlement files may arrive later and resolve payments still marked `Unknown`.

## Decision

Use a transactional outbox inside the PostgreSQL database for completed payment facts.

The Notifications module:

- Polls pending payment outbox events.
- Creates notification records.
- Retries delivery up to three attempts.
- Marks the final failed notification as undelivered.

The Reconciliation module:

- Imports settlement files.
- Matches biller reference, amount, and status.
- Reports matched, PayLink-only, biller-only, amount mismatch, and status mismatch records.
- Calls only the public PaymentService contract to resolve Unknown payments.

A confirmed settlement may produce Completed. A definitive refusal or no-payment result may produce Failed, then Refunded. An absence of evidence is never a refund signal.

## Alternatives

### Direct notification calls from Payment Processing

Pros:
- Lower latency.
- Fewer moving parts.

Cons:
- Notification failure can roll back or falsely affect payment completion.
- Delivery is not durable.

Rejected.

### External broker immediately

Pros:
- Independent workers.
- Better scaling.

Cons:
- Additional broker operations.
- Broker/database consistency complexity.
- Premature for the local modular-monolith phase.

Deferred behind the existing in-process transactional outbox.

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
- The outbox consumer can later move to RabbitMQ or Kafka without changing module domain rules.
