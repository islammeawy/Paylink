---
trigger: model_decision
description: Testing, CI/CD, PR review, and prompt-logging workflow standards for PayLink. Load when writing tests, updating CI/CD, creating PRs, or logging AI prompts.
---

# PayLink Testing, CI & Prompt-Logging Standards

## Enforcement Mechanisms
| Mechanism | What it protects | Implementation |
| :--- | :--- | :--- |
| **NestJS module boundaries** | Module organization | Expose only public contracts/facades via `*.module.ts` `exports`; `src/app.module.ts` is the composition root. |
| **TypeScript interfaces** | Layer contracts | Define ports as TypeScript `interface`s in `application/` or `ports/` before implementations. |
| **ESLint import restrictions** | Dependency rules | Enforced in `eslint.config.mjs` via `no-restricted-imports`. Always run `npm run lint`. |
| **Dependency injection** | Port-to-adapter wiring | Bind port tokens in NestJS module `providers` (`{ provide: TOKEN, useClass: Impl }`). |
| **Unit tests** | Business logic | Pure domain & use-case tests in `tests/unit/` (`npm run test:unit`). |
| **Integration tests** | DB & infrastructure | Real PostgreSQL tests in `tests/integration/` (`npm run test:integration`). |
| **E2E tests** | Full workflows | HTTP + mock-biller tests in `tests/e2e/` (`npm run test:e2e`). |
| **Pull request reviews** | Architecture & quality | Use `.github/pull_request_template.md` and verify `docs/prompt-log.md`. |
| **CI pipeline** | Merge safety | `.github/workflows/ci.yml` runs lint, unit/integration/E2E tests, coverage, and build. |

## Automatic Prompt Logging (Rule 8)
- For every feature, architecture change, design, implementation, refactoring, or test prompted, append a row to `docs/prompt-log.md` under `## Prompt Log Table` (before `---`).
- Format: `| YYYY-MM-DD | Student 1 | <Stage> | Antigravity (<Model>) | \`<Prompt>\` | <Summary> | **<Accepted/Fixed/Rejected>:** <Reason> |`
