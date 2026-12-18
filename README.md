# Paylink
PayLink: a backend system where customers pay
utility bills (electricity, water, mobile, internet)
from a digital wallet.

## Student 3: Payment Processing and Notifications

Student 3's implementation covers payment orchestration, the payment State pattern and history, request/callback idempotency, biller status retries, and isolated event-driven notifications. See the [Phase 5 architecture, lifecycle, API, and demo notes](docs/student3-architecture-and-changes.md#phase-5-architecture-api-demo-and-submission), the [State pattern catalogue entry](docs/patterns/state-payment-processing.md), and the [Phases 1–5 implementation record](docs/student3-architecture-and-changes.md).

### Start the Docker Compose stack

Run these commands from the repository root. The app container runs database migrations before starting. It connects to PostgreSQL by the Compose service name `db`, and to mock billers by `electroco`, `aquaco`, and `topupnet`; use `localhost` only from the host browser or host tools.

```powershell
docker compose config --quiet
docker compose up --build -d
docker compose ps
Invoke-RestMethod http://localhost:3000/health
```

The payment API is at `http://localhost:3000/api/v1/payments`; Swagger is at `http://localhost:3000/api/docs`. Follow app logs with `docker compose logs -f app`. Stop containers with `docker compose down`; this preserves the named PostgreSQL volume.

Compose configures these Student 3 settings:

| Variable | Value | Purpose |
| --- | --- | --- |
| `PAYMENT_RETRY_POLL_MS` | `1000` | Poll interval for due Unknown-payment status queries. |
| `NOTIFICATION_POLL_MS` | `1000` | Poll interval for outbox and notification work. |
| `NOTIFICATION_RETRY_DELAY_MS` | `5000` | Delay between failed notification deliveries. |
| `NOTIFICATION_CHANNELS` | `SMS,PUSH` | Default notification channels; `EMAIL` is also supported. |
| `DATABASE_URL` | PostgreSQL at `db:5432` | Database URL inside the Compose network. |
| `ELECTROCO_API_URL` | `http://electroco:4001` | ElectroCo adapter endpoint. |
| `AQUACO_API_URL` | `http://aquaco:4002` | AquaCo adapter endpoint. |
| `TOPUPNET_API_URL` | `http://topupnet:4003` | TopUpNet adapter endpoint. |

Compose does not seed biller, fee, or fraud configuration automatically. The seed scripts (`npm run seed:catalog`, `npm run seed:fees`, `npm run seed:fraud`) require the Node 22 development dependencies, including `tsx`, which are not installed in the production app image. Run them from the development/CI environment after the Compose database is healthy; for a host-run script, set `DATABASE_URL` to `postgresql://paylink:paylink@localhost:5432/paylink?schema=public`. Inside a container, use the service hostname `db` instead.

For host-run Node 22 tests against the Compose database, set the same `DATABASE_URL` to the published host port and enable database-backed tests:

```powershell
$env:DATABASE_URL = "postgresql://paylink:paylink@localhost:5432/paylink?schema=public"
$env:RUN_DB_INTEGRATION = "true"
npm run prisma:generate
npm run prisma:validate
npm run lint
npm run test:unit
npm run test:integration
npm run test:e2e
npm run test:cov
npm run build
```

CI uses Node 22 and its Postgres service on host port `5433`; the Docker Compose app still uses `db:5432` within its network. The Prisma schema requests a Linux Alpine engine for the app image, so generate the client in the matching container/CI environment when host engine downloads are unavailable.

### Student 3 API quick reference

- `POST /api/v1/payments`: body has `customerId`, `walletId`, `inquiryId`, `billReference`, and `inputs`; include the required `Idempotency-Key` header. Optional agent IDs are supported.
- `GET /api/v1/payments/:paymentId`: retrieve payment state and amounts.
- `POST /api/v1/payments/:paymentId/resolve`: admin-only manual resolution of `UNKNOWN` as `CONFIRMED` or `REFUSED`.
- `POST /api/v1/payments/callbacks/:billerCode`: biller callback with `x-callback-key`; sender authentication still needs Student 4 integration.
- `GET/PUT /api/v1/payments/admin/retry-config`: admin retry delays in minutes; default is `[1, 5, 15]`.

POST routes currently use Nest's default HTTP `201`; the payment body also contains a logical `httpStatus` value. Domain errors use their mapped HTTP status and a structured problem response. Full input, response, and status details are in the [Student 3 API notes](docs/student3-architecture-and-changes.md#student-3-api-reference).

Admin endpoints rely on `request.user.role === "ADMIN"` in production. The `x-user-role: ADMIN` fallback works only outside production. The Docker production image disables this fallback, so Student 1's authentication integration must populate the request identity before the admin flows are used in the running stack.

Unit, integration, coverage, lint, and build commands require the Node 22 development/CI environment; the production app image intentionally omits test and TypeScript tooling. Docker Compose provides the database and biller services used by that environment. The full 8-minute walkthrough and December 18, 2026 checklist are in the [Phase 5 notes](docs/student3-architecture-and-changes.md#eight-minute-team-demo-script).
