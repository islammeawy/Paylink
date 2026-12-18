# PayLink Web UI (`./web`)

Consumer-facing React + Vite + TypeScript + Tailwind CSS web app for PayLink bill payments.

## Features
1. **Pay a Bill:** Live biller selection (`GET /api/v1/billers`), 3-step checkout (`Details` -> `POST /api/v1/inquiries` bill summary -> `POST /api/v1/payments` with automatic `Idempotency-Key`), and explicit **Demo Checkout** fallback only on `404`/offline errors or when Demo Mode is enabled in Preferences.
2. **Activity & Receipts:** Local receipt history (`Paid` vs. `Demo` badges), clickable printable receipts, live status refresh (`GET /api/v1/payments/:paymentId`), and Payment ID lookup.
3. **Preferences:** Subtle header settings modal with live `/health` status, manual Demo Mode toggle, and `/api/docs` link.

## Running
```bash
# Terminal 1: Backend (:3000)
npm run dev        # development watch mode (or: npm run build && npm start)

# Terminal 2: Web UI (:5173, proxies /api and /health -> http://localhost:3000)
npm --prefix web install
npm --prefix web run dev
```

## Building
```bash
npm --prefix web run build
```
