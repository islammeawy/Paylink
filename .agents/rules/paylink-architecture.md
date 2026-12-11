---
trigger: always_on
description: Core PayLink Hexagonal Modular Monolith and financial integrity rules.
---

# PayLink Core Architecture Rules

1. **Domain Independence**: `src/modules/*/domain/**` must be pure TypeScript (no `@nestjs/*`, `pg`, Prisma, broker, or HTTP imports).
2. **Application Owns Use Cases**: Business operations live in `src/modules/*/application/`. `api/` controllers stay thin.
3. **Infrastructure Implements Ports**: Repositories and biller adapters implement `application/` or `ports/` interfaces.
4. **Modules Own Their Data**: Never query or update another module's tables directly; use explicit contracts or `src/shared/events/`.
5. **Financial Integrity First**: Balance changes must be atomic, concurrency-safe, use `src/shared/money/` exact math, record balanced double-entry ledger + audit entries, and enforce the 8 `PaymentState` values (never auto-refund `Unknown`).
6. **Events Represent Completed Facts**: Publish events only after commit using a transactional outbox.
7. **Test Before Integration**: Follow TDD (`tests/unit/`, `tests/integration/`, `tests/e2e/`).
8. **Prompt Logging**: Log every prompted feature/change in `docs/prompt-log.md` as `Student 1` (`YYYY-MM-DD`).
