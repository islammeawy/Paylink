# ElectroCo API v2 Change Request Report

- **Owner:** Student 4 — Biller Integration & DevOps
- **Requirement:** Section 2.4 & Section 4 (Phase 2, Item 5 — 5 points)
- **Goal:** Absorb ElectroCo's breaking API v2 changes (renamed fields, amounts in piasters, HMAC-SHA256 signed requests) inside the ElectroCo integration only, leaving all other PayLink modules untouched.

---

## 1. What Changed in ElectroCo API v2

| Aspect | ElectroCo v1 | ElectroCo v2 |
| :--- | :--- | :--- |
| Inquiry endpoint & body | `GET /bills/inquire?meterNumber=...` | `POST /v2/inquiries` with `{ meterId, requestId }` |
| Payment endpoint & body | `POST /payments/pay` with `{ ref, meter, amount }` | `POST /v2/payments` with `{ meterId, amountPiasters, paymentId, signatureVersion: "HMAC-SHA256" }` |
| Monetary unit | EGP string (`"350.00"`) | Exact integer piasters (`"35000"`, `Money.of(amount).multiply(100, 0).toFixedString(0)`) |
| Request authentication | Optional bearer API key | `x-paylink-signature` header (`HMAC-SHA256` hex digest of request body / `paymentId`) |
| Status query endpoint | `GET /payments/status?ref=...&biller=...` | `GET /v2/payments/status?paymentId=...` with `x-paylink-signature` |

---

## 2. Exact Files Changed for ElectroCo v2

Only integration, mock server, and integration-test files were modified for the v2 change request:

| File | Purpose of Change |
| :--- | :--- |
| `src/modules/biller-integration/adapters/electroco.adapter.ts` | Implemented v2 inquiry, payment, exact `Money`-based piaster conversion, HMAC-SHA256 signing, and signed v2 status queries. |
| `src/modules/biller-integration/factory/biller-adapter.factory.ts` | Reads `ELECTROCO_API_VERSION` (`V1` / `V2`) and `ELECTROCO_SIGNING_SECRET` to configure `ElectroCoAdapter`. |
| `mock-billers/server.cjs` | Added `/v2/inquiries`, `/v2/payments`, and `/v2/payments/status` with `amountPiasters` validation and `x-paylink-signature` verification. |
| `tests/unit/biller-integration/biller-adapter.test.ts` | Added unit tests verifying v2 field renaming, exact piaster rounding (`1.005` -> `"101"`), HMAC signature, and signed status queries. |
| `tests/unit/biller-integration/mock-biller-server.test.ts` | Added live adapter-to-mock-server test for signed ElectroCo v2 payment and status polling. |

### Modules Proven Untouched
The following modules required **zero code changes** to support ElectroCo v2 because they depend solely on `BILLER_ADAPTER_PORT` (`BillerAdapterPort`):
- `src/modules/accounts-wallet/**`
- `src/modules/biller-catalog/**`
- `src/modules/fees-commissions/**`
- `src/modules/fraud-checks/**`
- `src/modules/payment-processing/**` (note: `payment.controller.ts` was only updated separately for incoming TopUpNet callback signature verification, unrelated to ElectroCo v2)
- `src/modules/notifications/**`
- `src/modules/reconciliation/**`

---

## 3. Verification Commands

```bash
npm run lint
npm run build
npx jest --config config/jest.config.ts tests/unit/biller-integration/biller-adapter.test.ts
npx jest --config config/jest.config.ts tests/unit/biller-integration/mock-biller-server.test.ts
```

Switching between ElectroCo v1 and v2 at runtime requires only setting `ELECTROCO_API_VERSION=V2` and `ELECTROCO_SIGNING_SECRET` in environment configuration.
