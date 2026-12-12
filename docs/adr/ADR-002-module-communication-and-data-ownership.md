# ADR-002: Module Communication and Data Ownership

## Status

Accepted

## Context

PayLink is a modular monolith with financial workflows spanning Accounts & Wallet, Payment Processing, Fees & Commissions, Notifications, Reconciliation, and Biller Integration.

Direct cross-module database access would allow one module to bypass another module's invariants. It would also make future service extraction difficult.

## Decision

Each module owns its tables and exposes public application ports through NestJS module exports.

- Accounts & Wallet owns users, wallets, ledger journals, ledger entries, refunds, and audit state.
- Payment Processing owns inquiries, payments, idempotency records, state history, and retry records.
- Reconciliation owns settlement files and settlement records.
- Notifications owns notification logs.
- Biller Integration owns no PayLink financial tables.

Cross-module communication occurs through:

1. Injected public service interfaces.
2. NestJS module tokens such as `WALLET_SERVICE`.
3. Completed-fact outbox events for notification delivery.

Modules do not import another module's Prisma repositories or domain classes.

## Alternatives

### Shared database access

Pros:
- Shorter implementation.
- Simple joins.

Cons:
- Bypasses domain invariants.
- Creates hidden coupling.
- Makes data extraction and migration unsafe.

Rejected.

### Immediate distributed microservices

Pros:
- Independent deployment and scaling.

Cons:
- Distributed transactions and network failures.
- More infrastructure and operational complexity.
- Premature for the project scale.

Rejected for now.

## Consequences

- Module boundaries match ownership.
- Public contracts can be replaced by adapters or remote clients later.
- Some cross-module queries require explicit application calls.
- The transactional outbox prevents notification facts from being lost after commit.
