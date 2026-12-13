# ADR-003: Idempotency and Ledger Concurrency

## Status

Accepted

## Context

Slow networks can repeat a payment request. Concurrent wallet operations must not overdraw a wallet or create duplicate payments.

## Decision

Use an atomic `(customerId, idempotencyKey)` record in PostgreSQL as the idempotency boundary.

- Reuse with a matching request hash replays the stored response.
- Reuse with a conflicting payload returns a conflict.
- Concurrent processing states prevent a second operation from creating a second payment.

Use PostgreSQL transactions and `SELECT ... FOR UPDATE` on wallet rows for hold, capture, and release operations.

Financial state is represented by append-only `LedgerTransaction` and `LedgerEntry` records:

- Available balance is ledger debits and credits.
- Held balance is ledger debits and credits.
- Every journal has equal debits and credits.
- Database triggers reject unbalanced journals and negative wallet balances.

## Alternatives

### Mutable balance columns

Pros:
- Simple reads.
- Fewer joins.

Cons:
- High race risk.
- No complete history.
- Direct updates can destroy auditability.

Rejected.

### Application-only locking

Pros:
- Easy to implement.

Cons:
- Process-local locks do not protect all instances.
- Crashes and restarts can release locks incorrectly.

Rejected.

### Redis distributed lock

Pros:
- Fast lock coordination.

Cons:
- Extra dependency.
- Lock expiry can still allow duplicate work.
- PostgreSQL already provides the required consistency.

Deferred.

## Consequences

- Duplicate and concurrent requests are protected by the database.
- Ledger repair is reversible only through new adjustment journals.
- External biller calls occur after the hold transaction commits.
- Unknown funds remain held until definitive confirmation or refusal.
