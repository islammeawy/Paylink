# PayLink Web UI (`./web`)

Minimal React + Vite + TypeScript + Tailwind CSS UI for the PayLink bill-payment backend.

## Views
1. **Catalog & Inquiry:** Loads `GET /api/v1/billers`, renders dynamic input fields from `inputFields` metadata, and validates inquiries via `POST /api/v1/billers/services/:serviceId/validate`.
2. **Payments & Idempotency:** Submits `POST /api/v1/payments` with `Idempotency-Key` generation/override, supports `GET /api/v1/payments/:paymentId`, and renders RFC 7807 Problem Details errors.
3. **System Health & Docs:** Displays live `GET /health` status (`UP` / `DOWN`), explicit manual Mock Mode toggle (off by default, no auto-fallback), and `/api/docs` Swagger link.

## Running
```bash
# Terminal 1: Backend (:3000)
npm run dev

# Terminal 2: Web UI (:5173, proxies /api and /health -> http://localhost:3000)
npm --prefix web install
npm --prefix web run dev
```
