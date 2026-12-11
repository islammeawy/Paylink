# Wallet Domain Design

## 1. Domain Overview

What is the purpose of the wallet module?

## 2. Entities

- Account
- Wallet
- FinancialTransaction
- LedgerEntry

## 3. Business Rules

- A wallet belongs to an account.
- Available balance cannot be negative.
- Held balance cannot be negative.
- Every financial operation must be recorded.
- Ledger entries cannot be modified or deleted.
- Duplicate requests must not duplicate financial operations.

## 4. Wallet Operations

- Top-up
- Hold
- Capture
- Release
- Refund

## 5. Transaction Lifecycle

Document the states and allowed transitions.

## 6. Concurrency

How do we prevent two simultaneous requests
from spending the same available balance?

## 7. API Design

List the endpoints and their responsibilities.

## 8. Database Design

Define entities, fields, relationships,
constraints, and indexes.

## 9. Testing Strategy

Define normal cases, failure cases,
and concurrent request scenarios.