# Student 2 Developer Handoff Guide (For Students 3 & 4)

This guide gives **Student 3** (Payment Execution / Core Engine) and **Student 4** (Biller Integration / Reporting / Receipts / Notifications / Audit) everything needed to integrate with Student 2's modules (`biller-catalog`, `fees-commissions`, `fraud-checks`) without inspecting internal implementations.

---

## 1. Quick Start (Database, Migrations & Seeds)

Run PostgreSQL locally, apply Prisma migrations, and execute Student 2's three idempotent seed scripts (all defined in `package.json`):

```bash
# 1. Start PostgreSQL and apply baseline migrations
docker compose up -d db
npx prisma migrate deploy

# 2. Seed Student 2 modules (safe & idempotent; never overwrites runtime edits)
npm run seed:catalog
npm run seed:fees
npm run seed:fraud
```

### Seeded Defaults
| Seed Script | Seeded Entities / Rules |
| :--- | :--- |
| `npm run seed:catalog` | **ElectroCo** (`ELECTROCO` / `REST_JSON` / `ELECTRICITY`, `5.00–10000.00`, `meter_number: ^[0-9]{10}$`), **AquaCo** (`AQUACO` / `SOAP_XML` / `WATER`, `5.00–10000.00`, `account_number: ^[0-9]{8,12}$`), **TopUpNet** (`TOPUPNET` / `ASYNC_REST_WEBHOOK` / `MOBILE_TOPUP`, `5.00–1000.00`, `phone_number: ^01[0125][0-9]{8}$`), **NetCo** (`NETCO` / `BATCH_CSV` / `INTERNET`, `50.00–2000.00`, `landline_number: ^0[0-9]{8,9}$`, optional `subscriber_name`) |
| `npm run seed:fees` | Electricity `2.50 EGP` (`FIXED`), Water `2.50 EGP` (`FIXED`), Mobile Top-Up `1.5%` min `1.00 EGP` (`PERCENTAGE_MIN`), Internet `2.00 EGP <= 200.00` else `4.00 EGP` (`TIERED`), plus `system_configs`: `fees.agent_commission_rate = "40"`, `fees.rounding_mode = "HALF_UP"` |
| `npm run seed:fraud` | `system_configs`: `limits.basic_daily_limit = "5000.00"`, `limits.verified_daily_limit = "30000.00"`, `limits.min_payment_amount = "5.00"`, `limits.max_payment_amount = "10000.00"`, `fraud.velocity_max_attempts = "5"`, `fraud.velocity_window_seconds = "60"`, `fraud.velocity_block_minutes = "10"` |

---

## 2. Public Ports & NestJS DI Tokens (What to Inject)

Import the NestJS modules into your feature module (`*.module.ts`) and inject the public Symbol tokens inside your `application/` use cases.

### Module & Import Paths Reference

| Port Token | NestJS Module to Import | Interface & Token Import Path (from `src/modules/<yours>/application/`) |
| :--- | :--- | :--- |
| `BILLER_CATALOG_SERVICE` | `BillerCatalogModule` (`../biller-catalog/biller-catalog.module`) | `../../biller-catalog/application` (interface `BillerCatalogService`) |
| `FEE_CALCULATOR` | `FeesCommissionsModule` (`../fees-commissions/fees-commissions.module`) | `../../fees-commissions/application` (interface `FeeCalculator`) |
| `FRAUD_CHECKER` | `FraudChecksModule` (`../fraud-checks/fraud-checks.module`) | `../../fraud-checks/application` (interface `FraudChecker`) |

### Exact Port Contracts

```ts
// src/modules/biller-catalog/application/biller-catalog.port.ts
export interface BillerCatalogService {
  listActiveBillers(): Promise<BillerSummaryDto[]>;
  getServiceConfig(serviceId: string): Promise<BillerServiceConfigDto>;
  getServiceConfigByCode(billerCode: string, serviceCode: string): Promise<BillerServiceConfigDto>;
  validatePaymentInput(command: ValidatePaymentInputCommand): Promise<PaymentInputValidationResult>;
}

// src/modules/fees-commissions/application/fee-calculator.port.ts
export interface FeeCalculator {
  calculateFee(command: CalculateFeeCommand): Promise<FeeCalculationResult>;
  calculateAgentCommission(command: CalculateCommissionCommand): Promise<AgentCommissionResult>;
}

// src/modules/fraud-checks/application/fraud-checker.port.ts
export interface FraudChecker {
  evaluate(context: FraudEvaluationContext): Promise<FraudCheckResult>;
  isAccountBlocked(customerId: string, now?: Date): Promise<AccountBlockStatus>;
}
```

### Student 3 Copy-Paste Integration Example (Payment Flow)

**Module wiring (`payment-processing.module.ts`):**
```ts
import { Module } from "@nestjs/common";
import { BillerCatalogModule } from "../biller-catalog/biller-catalog.module";
import { FeesCommissionsModule } from "../fees-commissions/fees-commissions.module";
import { FraudChecksModule } from "../fraud-checks/fraud-checks.module";

@Module({
  imports: [BillerCatalogModule, FeesCommissionsModule, FraudChecksModule],
  providers: [/* your use cases */],
})
export class PaymentProcessingModule {}
```

**Use case orchestration (`application/process-payment.use-case.ts`):**
```ts
import { Inject, Injectable } from "@nestjs/common";
import {
  BILLER_CATALOG_SERVICE,
  type BillerCatalogService,
} from "../../biller-catalog/application";
import {
  FEE_CALCULATOR,
  type FeeCalculator,
} from "../../fees-commissions/application";
import {
  FRAUD_CHECKER,
  type FraudChecker,
} from "../../fraud-checks/application";
import { ValidationError } from "../../../shared/errors";
import { Money } from "../../../shared/money";

@Injectable()
export class ProcessPaymentUseCase {
  constructor(
    @Inject(BILLER_CATALOG_SERVICE)
    private readonly catalog: BillerCatalogService,
    @Inject(FRAUD_CHECKER)
    private readonly fraudChecker: FraudChecker,
    @Inject(FEE_CALCULATOR)
    private readonly feeCalculator: FeeCalculator,
  ) {}

  async preFlightCheck(params: {
    customerId: string;
    userTier: "BASIC" | "VERIFIED";
    billerCode: string;
    serviceCode: string;
    inputs: Record<string, string>;
    billAmount: string;
    dailyUsedAmount: string; // Student 3 UTC-day sum of Completed + in-flight bills (excl. fees)
    isIdempotentReplay?: boolean;
    isAgentAssisted?: boolean;
  }) {
    // 1. Validate biller availability, input schema, and service bounds
    const validation = await this.catalog.validatePaymentInput({
      billerCode: params.billerCode,
      serviceCode: params.serviceCode,
      inputs: params.inputs,
      amount: params.billAmount,
    });
    if (!validation.valid) {
      throw new ValidationError("Invalid bill payment inputs", "INVALID_PAYMENT_INPUT", {
        errors: validation.errors,
      });
    }

    // 2. Run ordered fraud chain (Blocked -> Velocity -> Bounds -> Daily Limit)
    // Runs atomically inside pg_advisory_xact_lock(hashtext(customerId))
    const fraudDecision = await this.fraudChecker.evaluate({
      customerId: params.customerId,
      userTier: params.userTier,
      billAmount: params.billAmount,
      dailyUsedAmount: params.dailyUsedAmount,
      isIdempotentReplay: params.isIdempotentReplay,
    });
    if (!fraudDecision.allowed) {
      // Student 3 transitions Payment -> Rejected with fraudDecision.reasonCode
      return { rejected: true as const, fraudDecision };
    }

    // 3. Calculate service fee (applies active promotion if applicable)
    const fee = await this.feeCalculator.calculateFee({
      billerId: validation.serviceConfig.billerId,
      serviceId: validation.serviceConfig.serviceId,
      billAmount: params.billAmount,
    });

    // 4. Calculate 40% agent commission (credit ONLY after payment enters Completed)
    const commission = params.isAgentAssisted
      ? await this.feeCalculator.calculateAgentCommission({ feeAmount: fee.feeAmount })
      : null;

    // Total amount to hold = Money.of(fee.totalAmount) (exact decimal string, e.g. "102.50")
    const holdAmount = Money.of(fee.totalAmount);

    return {
      rejected: false as const,
      serviceConfig: validation.serviceConfig,
      fee,
      commission,
      holdAmount: holdAmount.toFixedString(),
    };
  }
}
```

> **Note for Student 4 (Biller Integration):** Inject `BILLER_CATALOG_SERVICE` to read `serviceConfig.protocol` (`REST_JSON`, `SOAP_XML`, `ASYNC_REST_WEBHOOK`, `BATCH_CSV`), `billerCode`, `serviceCode`, and `inputFields` when routing requests to adapters, without querying `billers` or `biller_services` directly.

---

## 3. Shared Utilities & Exceptions (`src/shared/`)

### Exact Monetary Math (`src/shared/money`)
Never use JavaScript `number` arithmetic for EGP calculations. Import `Money` (backed by `decimal.js`, `precision: 20`, `ROUND_HALF_UP`):

```ts
import { Money, type MoneyInput } from "../../../shared/money";

const bill = Money.of("101.00");
const fee = bill.percentage("1.5", 2); // "1.52" (ROUND_HALF_UP)
const total = bill.add(fee);           // "102.52"
total.toFixedString();                 // "102.52"
```

- `Money.of(...)` automatically rejects `""`, non-numeric strings, `NaN`, `Infinity`, and `-Infinity` with `ValidationError` (`"INVALID_MONEY_AMOUNT"`).

### Domain Error Hierarchy (`src/shared/errors`)
Global `DomainExceptionFilter` (`src/infrastructure/http/domain-exception.filter.ts`) maps every `DomainError` subclass to `{ statusCode, errorCode, message, details? }`:

| Class | HTTP Status | Default `errorCode` | Typical Student 2 Causes |
| :--- | :---: | :--- | :--- |
| `ValidationError` | `422` (or `400`) | `VALIDATION_ERROR` | Non-positive bill amount, invalid fees/dates/limits, `INVALID_FRAUD_INPUT`, `INVALID_MONEY_AMOUNT` |
| `ForbiddenError` | `403` | `FORBIDDEN` | Non-admin access (`ADMIN_ROLE_REQUIRED`) |
| `NotFoundError` | `404` | `NOT_FOUND` | `BILLER_NOT_FOUND`, `BILLER_SERVICE_NOT_FOUND`, `FEE_CONFIGURATION_NOT_FOUND`, `FRAUD_BLOCK_NOT_FOUND` |
| `ConflictError` | `409` | `CONFLICT` | Duplicate biller/service code (`P2002`), overlapping active promotion |
| `ServiceUnavailableError` | `503` | `SERVICE_UNAVAILABLE` | `BILLER_DISABLED`, `BILLER_SERVICE_DISABLED` |

> **Important Behavioral Distinction:**
> - `validatePaymentInput(...)` **throws** `NotFoundError` (404) or `ServiceUnavailableError` (503) when disabled, and **returns** `{ valid: false, errors }` for input field / service-bound errors.
> - `fraudChecker.evaluate(...)` **returns** `{ allowed: false, reasonCode, message, remainingDailyLimit?, blockedUntil? }` (`ACCOUNT_BLOCKED`, `VELOCITY_LIMIT_EXCEEDED`, `BELOW_MINIMUM_PAYMENT_AMOUNT`, `EXCEEDS_MAXIMUM_PAYMENT_LIMIT`, `DAILY_LIMIT_EXCEEDED`) for normal policy rejections, and only throws `ValidationError` on malformed context arguments.

---

## 4. Database & Hexagonal Boundary Rules (Do Not Violate!)

`npm run lint` (`eslint.config.mjs`) strictly enforces hexagonal & module isolation rules:

1. **Owned Tables (Rule 4):** Student 2 owns **`billers`**, **`biller_services`**, **`fee_configurations`**, **`promotions`**, **`fraud_blocks`**, **`velocity_attempts`**, and **`system_configs`** (`fees.*`, `limits.*`, `fraud.*` keys). Do **not** query, join, or mutate these tables directly from `accounts-wallet`, `payment-processing`, `biller-integration`, `notifications`, or `reconciliation` Prisma repositories—call the exported ports above instead.
2. **Forbidden Cross-Module Imports:** Other modules may **only** import `../<module>/<module>.module` (in NestJS modules) and `../../<module>/application` (public ports & DTOs). Importing `domain/`, `infrastructure/`, `api/`, or `adapters/` across module boundaries fails `npm run lint`.
3. **Pure Domain Layer (Rule 1):** Files inside any `domain/` folder cannot import `@nestjs/*`, `@prisma/*`, `pg`, HTTP clients, or `../application`/`../infrastructure`/`../api`.

---

## 5. REST Endpoints & Swagger (`/api/docs`)

Interactive OpenAPI docs are served at `GET /api/docs` when running `npm run dev`. Admin routes require `AdminRoleGuard`.

| Access | Method | Route | Purpose |
| :--- | :--- | :--- | :--- |
| Public | `GET` | `/api/v1/billers` | List active billers & active services |
| Public | `GET` | `/api/v1/billers/:code/services/:serviceCode` | Get service metadata, min/max bounds, & input schema |
| Public | `POST` | `/api/v1/billers/services/:serviceId/validate` | Validate inputs and optional bill amount against schema |
| Admin | `POST` | `/api/v1/admin/billers` | Create biller (`409` on duplicate code) |
| Admin | `PATCH` | `/api/v1/admin/billers/:id` | Update biller metadata (`404` if missing) |
| Admin | `PATCH` | `/api/v1/admin/billers/:id/status` | Enable/disable biller (`isActive`) |
| Admin | `POST` | `/api/v1/admin/billers/:billerId/services` | Add service to biller |
| Admin | `PATCH` | `/api/v1/admin/services/:id` | Update service schema, bounds, or active status |
| Admin | `GET` | `/api/v1/admin/fees` | List active service fee configurations |
| Admin | `PUT` | `/api/v1/admin/fees/:serviceId` | Replace active fee strategy/parameters (`422` if negative) |
| Admin | `GET` | `/api/v1/admin/promotions` | List biller zero-fee promotions |
| Admin | `PUT` | `/api/v1/admin/promotions` | Configure zero-fee promotion window (`409` overlap / `422` dates) |
| Admin | `GET` | `/api/v1/admin/fraud/limits` | Read active runtime daily, bounds, and velocity limits |
| Admin | `PUT` | `/api/v1/admin/fraud/limits` | Partially & atomically update fraud limits (`422` invalid bounds) |
| Admin | `GET` | `/api/v1/admin/fraud/blocks` | List fraud blocks (`?customerId=...&activeOnly=true`) |
| Admin | `POST` | `/api/v1/admin/fraud/blocks` | Manually block a customer (`201`) |
| Admin | `DELETE` | `/api/v1/admin/fraud/blocks/:id` | Unblock/deactivate a customer fraud block (`200` / `404`) |

---

## 6. Known Temporary Placeholders (Pending Student 1 & 4)

1. **`AdminRoleGuard` (`src/shared/security/admin-role.guard.ts`):**
   - Prefers authenticated `request.user?.role === "ADMIN"`. Outside `NODE_ENV === "production"`, it allows temporary `x-user-role: ADMIN` and `x-actor-id` headers so integration/E2E tests can run before Student 1 wires `JwtAuthGuard` globally. Removing the fallback only requires deleting the non-prod header branch in `src/shared/security/admin-role.guard.ts` once JWT auth is live.
2. **`PrismaAuditLogger` (`AUDIT_LOGGER_PORT` in `src/shared/audit/`):**
   - All Student 2 modules require `AUDIT_LOGGER_PORT` in constructors and are now wired to [PrismaAuditLogger](../../src/infrastructure/audit/prisma-audit-logger.ts) writing to the `audit_logs` PostgreSQL table (`ConsoleAuditLogger` remains available as a lightweight fallback for isolated unit tests).
