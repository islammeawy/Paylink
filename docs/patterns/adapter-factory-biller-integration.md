# Design Pattern Catalogue: Adapter & Factory Patterns for Biller Integration

- **Patterns:** Adapter (GoF structural) & Factory (GoF creational)
- **Owner:** Student 4 — Integrations & DevOps
- **Final code:**
  - Port: `src/modules/biller-integration/ports/biller-adapter.port.ts`
  - Base & Adapters: `src/modules/biller-integration/adapters/`
  - Factory: `src/modules/biller-integration/factory/biller-adapter.factory.ts`
- **Related tests:** `tests/unit/biller-integration/biller-adapter.test.ts`, `tests/unit/biller-integration/mock-biller-server.test.ts`
- **Brief reference:** Section 2.4 (Three incompatible billers + ElectroCo v2 change request) and Section 3.4 (Design patterns)

## 1. Problem solved

PayLink integrates with external billers that speak completely different protocols, field names, and error formats:
- **ElectroCo** uses REST/JSON (and in v2 switches to renamed fields, piasters instead of EGP, and HMAC-SHA256 request signatures).
- **AquaCo** uses SOAP-style XML over HTTP with `<AccountNumber>`, `<DueAmount>`, and `<ErrorCode>` tags.
- **TopUpNet** uses asynchronous REST/JSON (`202 ACCEPTED`) followed by webhook callbacks.

If `PaymentService` talked to these APIs directly, every payment orchestration method would contain protocol-specific `if/else` branching, and any vendor API change (such as ElectroCo v2) or new biller would force edits inside `payment-processing`.

The **Adapter** pattern normalizes every biller behind one common `BillerAdapterPort` (`inquire`, `pay`, `queryStatus`, `handleCallback`) returning canonical `CONFIRMED | REFUSED | UNKNOWN` outcomes. The **Factory** pattern (`BillerAdapterFactory`) encapsulates adapter instantiation and environment configuration (`ELECTROCO_API_VERSION`, URLs, signing secrets) by `billerCode`.

## 2. Before vs. After

### Before (direct protocol coupling risk)
Without `BillerAdapterPort` and `BillerAdapterFactory`, payment orchestration had to branch on biller codes and parse raw JSON/XML inline, leaking vendor field names (`meterNumber`, `AccountNumber`, `amountPiasters`) into the core payment domain.

### After (Adapter + Factory in `biller-integration`)
- `HttpBillerAdapter` (`src/modules/biller-integration/adapters/http-biller-adapter.ts`) enforces the shared 10-second `AbortController` timeout (`BillerTimeoutError`), HTTP `>= 500` isolation (`BillerUnavailableError`), and canonical response mapping.
- `ElectroCoAdapter`, `AquaCoAdapter`, and `TopUpNetAdapter` implement only `providerInquire`, `providerPay`, `providerQueryStatus`, and `providerHandleCallback`.
- `BillerAdapterFactory.create(billerCode)` selects and configures the adapter; `FactoryBillerAdapter` is bound to `BILLER_ADAPTER_PORT` in `BillerIntegrationModule`.

## 3. AI Refactoring Critique

During implementation and review of the AI-assisted adapter code, three concrete flaws were caught and fixed:
1. **Floating-point piaster conversion:** Initial AI code used `Math.round(Number(request.amount) * 100)` in `ElectroCoAdapter`. For `"1.005"`, binary IEEE-754 arithmetic produced `"100"` instead of `"101"` (`ROUND_HALF_UP`). Fixed by using `Money.of(request.amount).multiply(100, 0).toFixedString(0)`.
2. **Missing v2 status query & mock endpoints:** Initial `ElectroCoAdapter.providerQueryStatus` only supported v1 (`/payments/status`), and `mock-billers/server.cjs` lacked `/v2/*` routes and simulation modes (`DELAY`, `OUTAGE`, `FAIL`). Added signed `/v2/payments/status` and full simulation support.
3. **Incomplete AquaCo outage isolation:** `AquaCoAdapter` read XML text directly without checking `response.status >= 500`, so a `503` outage returned an unrecognized `UNKNOWN` instead of throwing `BillerUnavailableError`. Added explicit `>= 500` checks across all three AquaCo operations.

## 4. Pattern-to-Folder Mapping

| Pattern | Role | Repository Path |
| :--- | :--- | :--- |
| Adapter (Port) | Common biller contract | `src/modules/biller-integration/ports/biller-adapter.port.ts` |
| Adapter (Base) | Shared timeout, error isolation & mapping | `src/modules/biller-integration/adapters/http-biller-adapter.ts` |
| Adapter (Concrete) | ElectroCo v1/v2, AquaCo XML, TopUpNet async | `src/modules/biller-integration/adapters/*.adapter.ts` |
| Factory | Adapter creation & env config selection | `src/modules/biller-integration/factory/biller-adapter.factory.ts` |
