## Summary
<!-- Describe what this PR changes, which requirements (FR/US/Hard Case) it addresses, and why. -->

## Architecture & Hexagonal Boundaries Checklist
- [ ] **NestJS module boundaries**: Module encapsulates its internals and only exposes explicit contracts via its NestJS module exports.
- [ ] **TypeScript interfaces**: Application/domain layers define ports as TypeScript interfaces; no concrete repository or biller SDK leaks inward.
- [ ] **ESLint import restrictions**: `npm run lint` passes with zero boundary violations (`domain/` has zero framework/DB/HTTP imports).
- [ ] **Dependency injection**: Implementations in `infrastructure/` and `adapters/` are bound to interface tokens in NestJS module providers.
- [ ] **Data ownership & financial integrity**: No cross-module table updates; wallet changes are atomic, concurrency-safe, exact decimal/integer, and recorded in the double-entry ledger.
- [ ] **Events & outbox**: Events represent committed facts only and are dispatched through the outbox/messaging abstraction.

## Testing & Verification Checklist
- [ ] **Unit tests** (`npm run test:unit`): Business logic and domain invariants tested in isolation.
- [ ] **Integration tests** (`npm run test:integration`): Database transactions, concurrency, idempotency, and infrastructure adapters tested against PostgreSQL.
- [ ] **E2E tests** (`npm run test:e2e`): End-to-end API/workflow tests pass.
- [ ] **Build & CI** (`npm run build` / `npm run test:cov`): TypeScript compiles cleanly and coverage meets targets.

## AI-Driven Development Log
- [ ] Updated `docs/prompt-log.md` if AI generated more than half of the change or if AI mistakes were fixed/rejected.
- [ ] Named the AI tool in the commit message if AI wrote more than half of a change.
