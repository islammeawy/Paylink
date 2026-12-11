# PayLink System Requirements Specification (SRS)
**Project:** PayLink Utility Bill-Payment and Digital Wallet Backend  
**Document Version:** 1.0.0 (Phase 1 Deliverable)  
**Lead Contributor:** Student 1 (Requirements Lead — Part A: Core Business Requirements & Foundation)  
**Contributor:** Student 2 (Requirements — US-15 to US-28, Ambiguities 6–12, and traceability for FR-14 to FR-28)  
**Target Delivery Date:** Wednesday 25 November 2026  

---

## Table of Contents
1. [Project Problem Summary](#1-project-problem-summary)
2. [Scope and System Boundaries](#2-scope-and-system-boundaries)
3. [Stakeholder Analysis](#3-stakeholder-analysis)
4. [Domain Model & Core Business Rules](#4-domain-model--core-business-rules)
5. [User Stories & Acceptance Criteria (US-01 to US-28)](#5-user-stories--acceptance-criteria-us-01-to-us-28)
   - [US-01: Customer Registration & Tier-1 Basic Profile Setup](#us-01-customer-registration--tier-1-basic-profile-setup)
   - [US-02: Account Verification Upgrade & KYC Limits Increase](#us-02-account-verification-upgrade--kyc-limits-increase)
   - [US-03: Real-Time Wallet Balance & Transaction History View](#us-03-real-time-wallet-balance--transaction-history-view)
   - [US-04: Digital Wallet Top-Up via Card Simulation & Agent Cash](#us-04-digital-wallet-top-up-via-card-simulation--agent-cash)
   - [US-05: Double-Entry Immutable Ledger Recording](#us-05-double-entry-immutable-ledger-recording)
   - [US-06: Administrative Biller and Service Catalog Management](#us-06-administrative-biller-and-service-catalog-management)
   - [US-07: Public Biller Catalog Discovery & Input Validation Schemas](#us-07-public-biller-catalog-discovery--input-validation-schemas)
   - [US-08: Real-Time Biller Debt Inquiry & Fee Breakdown Preview](#us-08-real-time-biller-debt-inquiry--fee-breakdown-preview)
   - [US-09: Wallet-Funded Bill Payment Initiation](#us-09-wallet-funded-bill-payment-initiation)
   - [US-10: Strict Idempotency Handling for Payment Requests](#us-10-strict-idempotency-handling-for-payment-requests)
   - [US-11: Payment State Machine & Deterministic Transitions](#us-11-payment-state-machine--deterministic-transitions)
   - [US-12: Pre-Authorization Funds Reservation (Available-to-Held Balance)](#us-12-pre-authorization-funds-reservation-available-to-held-balance)
   - [US-13: Biller Rejection Handling & Immediate Hold Release](#us-13-biller-rejection-handling--immediate-hold-release)
   - [US-14: Biller Timeout Handling, Unknown State & Hold Retention](#us-14-biller-timeout-handling-unknown-state--hold-retention)
   - [US-15: Multi-Protocol Biller Adapter Integration](#us-15-multi-protocol-biller-adapter-integration)
   - [US-16: TopUpNet Asynchronous Callback Handling](#us-16-topupnet-asynchronous-callback-handling)
   - [US-17: Service Fee Calculation and Promotion Window](#us-17-service-fee-calculation-and-promotion-window)
   - [US-18: Agent-Assisted Payment and Commission](#us-18-agent-assisted-payment-and-commission)
   - [US-19: Payment Amount and Daily Limit Enforcement](#us-19-payment-amount-and-daily-limit-enforcement)
   - [US-20: Velocity Fraud Check and Temporary Block](#us-20-velocity-fraud-check-and-temporary-block)
   - [US-21: Support Payment Search and Full History](#us-21-support-payment-search-and-full-history)
   - [US-22: Support Account Block and Unblock](#us-22-support-account-block-and-unblock)
   - [US-23: Payment Notifications with Retry and Undelivered Status](#us-23-payment-notifications-with-retry-and-undelivered-status)
   - [US-24: Runtime Configuration of Fees and Limits](#us-24-runtime-configuration-of-fees-and-limits)
   - [US-25: Audit Logging of Money Movements and Admin Actions](#us-25-audit-logging-of-money-movements-and-admin-actions)
   - [US-26: Nightly Settlement Reconciliation Report](#us-26-nightly-settlement-reconciliation-report)
   - [US-27: Refund Request and Support Approval](#us-27-refund-request-and-support-approval)
   - [US-28: Admin Daily Statistics](#us-28-admin-daily-statistics)
6. [Non-Functional Requirements (NFR Section)](#6-non-functional-requirements-nfr-section)
7. [Ambiguities, AI Inquiries, and Architectural Decisions](#7-ambiguities-ai-inquiries-and-architectural-decisions)
8. [Traceability Matrix](#8-traceability-matrix)

---

## 1. Project Problem Summary

In the Egyptian financial ecosystem, millions of consumers settle essential household utilities—including electricity, municipal water, mobile telecom recharges, and residential broadband—every month. Historically, this model relied on physical queuing at utility branch offices or unmonitored cash transactions at local kiosks. Leading electronic payment providers (such as Fawry and Vodafone Cash) have demonstrated the critical necessity for centralized, high-availability digital payment aggregators.

However, operating a payment switch and digital wallet entails profound financial, operational, and regulatory responsibilities. If a consumer pays an electricity bill but the system drops the confirmation due to a biller timeout, or if a customer's wallet is debited twice due to an unhandled retry, customer trust is permanently impaired, the operating company absorbs financial deficits, and regulatory sanctions ensue.

**PayLink** is designed to solve this problem by providing a high-integrity, resilient backend platform that bridges end-users and commercial agents with diverse third-party billers. The core challenges PayLink addresses are:
1. **Financial Integrity & Double-Entry Invariance:** Guaranteeing that customer funds are never lost, duplicated, or corrupted under concurrent payment attempts. Balances are derived from immutable ledger transactions rather than mutable fields.
2. **Heterogeneous Protocol Harmonization:** Abstracting vastly disparate external biller integration protocols—ranging from rapid modern JSON/REST APIs (ElectroCo) and legacy slow SOAP/XML endpoints (AquaCo) to asynchronous webhook-based systems (TopUpNet) and offline batch CSV reconciliations (NetCo)—behind a unified, decoupled adapter layer.
3. **Resilient Failure Handling:** Handling unpredictable network timeouts and external provider downtimes through a two-phase fund holding pattern, deterministic payment state machines, controlled exponential retries, and overnight settlement reconciliation.

---

## 2. Scope and System Boundaries

### 2.1 In-Scope (Phase 1 Foundation & System Design)
- **Account & Identity Management:** Tiered customer registration (Basic vs. Verified) with dynamic spending ceilings.
- **Dual-Balance Wallet & Ledger Architecture:** Segregation of `available_balance` and `held_balance` backed by an append-only double-entry ledger.
- **Biller Catalog Management:** Dynamic administration of biller companies, specific billable services, and metadata schema validation (e.g., meter numbers, phone numbers).
- **Inquiry & Cost Estimation Engine:** Pre-payment inquiry querying upstream billers and calculating transparent service fees, tiered brackets, and promotional waivers.
- **Orchestrated Payment Pipeline:** Strict two-phase financial processing: pre-authorization hold -> biller adapter dispatch -> settlement or compensation release.
- **Idempotency Engine:** Deterministic deduplication preventing duplicate payments and race conditions using unique idempotency keys.
- **Payment Lifecycle State Machine:** Strict enforcement of transition rules among states: `Initiated`, `FundsHeld`, `SentToBiller`, `Completed`, `Failed`, `Unknown`, `Refunded`, and `Rejected`.
- **Automated Failure Compensation:** Instant release of reserved funds to the customer's available balance upon biller refusal or pre-check rejections.

### 2.2 System Context & Boundaries
```
+-----------------------------------------------------------------------------------+
|                               PAYLINK SYSTEM BOUNDARY                             |
|                                                                                   |
|   +-----------------------+     +------------------------+     +--------------+   |
|   |  Accounts & Wallets   | <-> |   Payment Orchestrator | <-> | Biller       |   |
|   |  - Double-Entry GL    |     |   - State Machine      |     | Integration  |   |
|   |  - Hold/Release Logic |     |   - Idempotency Lock   |     | Adapters     |   |
|   +-----------------------+     +------------------------+     +-------+------+   |
|               ^                             ^                          |          |
|               |                             |                          |          |
+---------------|-----------------------------|--------------------------|----------+
                |                             |                          |
        +-------v-------+             +-------v-------+          +-------v-------+
        | Retail Client |             | Point-of-Sale |          | Upstream      |
        | Mobile App /  |             | Agent Terminal|          | Utility       |
        | Web Frontend  |             | Gateway       |          | Billers       |
        +---------------+             +---------------+          +---------------+
```

### 2.3 Out-of-Scope for Phase 1
- Real interbank clearing systems (simulated payment cards and internal agent cash deposits are used).
- Physical POS terminal driver implementations.
- Production SMS/push cellular carrier gateways (simulated notification workers with logged delivery states are used).
- Frontend UI visual polish (the core deliverable is an architectural foundation, robust domain logic, and a RESTful API).

---

## 3. Stakeholder Analysis

| Stakeholder Persona | Role & Description | Primary Concerns & Expectations |
| :--- | :--- | :--- |
| **Retail Customer (Sara)** | End consumer paying personal utility bills via smartphone. | Instant bill inquiries, transparent fee calculation before payment, zero double-charging, fast failure notification, and immediate fund release on failure. |
| **Retail Agent (Amr)** | Small merchant running a PayLink terminal serving cash-paying customers. | Fast payment execution, automated tracking of earned commission (40% of service fee), and clear transaction audit history. |
| **Upstream Biller (ElectroCo, AquaCo, etc.)** | Utility provider integrating with PayLink to collect payments. | Reliable reference numbers, protection from duplicate calls, strict adherence to timeout budgets, and accurate nightly settlement reconciliation. |
| **PayLink Operations & Support** | Internal support staff diagnosing failed transactions and disputes. | Unambiguous transaction states (especially `Unknown` vs `Failed`), audit trail of every state transition, and ability to inspect payment references. |
| **Compliance & Financial Auditor** | Regulatory body and internal financial controller. | Absolute ledger consistency, zero direct manipulation of balances, exact decimal currency arithmetic, and complete audit trail. |
| **System Administrator** | DevOps and system operators managing runtime configurations. | Zero-downtime updates of fee rules and limits, containerized health monitoring, and modular architecture allowing new billers without system redeployment. |

---

## 4. Domain Model & Core Business Rules

The system adheres strictly to the canonical business rules defined in Section 2.6 and Section 2.5 of the PayLink Specification:

### 4.1 Business Rules Table
| Rule Reference | Parameter Name | Canonical Value | System Impact |
| :--- | :--- | :--- | :--- |
| **BR-01** | Basic Account Daily Limit | 5,000.00 EGP | Cumulative completed payments within 24 hours cannot exceed this ceiling for basic profiles. |
| **BR-02** | Verified Account Daily Limit | 30,000.00 EGP | Elevated ceiling granted upon verified national identity verification. |
| **BR-03** | Single Payment Bounds | Min: 5.00 EGP<br>Max: 10,000.00 EGP | Individual payment requests outside this inclusive range are rejected at validation. |
| **BR-04** | Electricity & Water Service Fee | Fixed 2.50 EGP | Flat transaction surcharge applied to ElectroCo and AquaCo services. |
| **BR-05** | Mobile Top-Up Service Fee | 1.5% of amount (Min 1.00 EGP) | Dynamic proportional surcharge with absolute 1.00 EGP floor. |
| **BR-06** | Internet Service Fee | Tiered: 2.00 EGP up to 200.00 EGP, 4.00 EGP above 200.00 EGP | Bracketed fee structure evaluated against bill face value. |
| **BR-07** | Promotional Fee Override | Fee = 0.00 EGP | Configurable date-window promotional waiver for a targeted biller. |
| **BR-08** | Agent Commission | 40% of customer service fee | Credited to agent wallet strictly upon successful `Completed` transition. |
| **BR-09** | Velocity Fraud Rule | More than 5 payments in 60 seconds | Triggers automated temporary account lock for 10 minutes. |
| **BR-10** | Biller Network Timeout | 10.00 seconds | Calls exceeding 10s force transition to `Unknown`. Money remains held. |
| **BR-11** | Currency Precision | Exact Decimal (Fixed Point) | Floating-point primitives (`float`, `double`) are strictly prohibited. Monetary fields use `DECIMAL(18, 4)`. |

### 4.2 Payment State Machine Model (Section 2.5)
Every payment entity resides in exactly one state at any moment. Permissible transitions are strictly bounded:

```
                          +-------------------+
                          |     Initiated     |
                          +-------------------+
                             /             \
    [Fraud/Limit fails or   /               \ [Fraud checks pass &
     insufficient funds]   /                 \  funds available]
                          v                   v
                   +------------+      +---------------+
                   |  Rejected  |      |   FundsHeld   |
                   +------------+      +---------------+
                      (Final)                  |
                                               | [Request sent to biller]
                                               v
                                       +---------------+
                                       |  SentToBiller |
                                       +---------------+
                                        /      |      \
                  [Biller confirms]    /       |       \ [Timeout > 10s]
                                      /        |        \
                                     v         |         v
                             +-----------+     |    +-----------+
                             | Completed |     |    |  Unknown  |
                             +-----------+     |    +-----------+
                                (Final)        |      /       \
                                               |     /         \ [Biller later confirms via
                       [Biller refuses/fails]  |    /           \ retry/callback/reconciliation]
                                               |   /             \
                                               v  v               v
                                         +-----------+      +-----------+
                                         |   Failed  |      | Completed |
                                         +-----------+      +-----------+
                                               |               (Final)
                                               | [Hold released to wallet]
                                               v
                                         +-----------+
                                         |  Refunded |
                                         +-----------+
                                            (Final)
```

> **State Invariance Rules:**
> - `Completed`, `Rejected`, and `Refunded` are terminal states.
> - A transaction in `Unknown` is **never refunded automatically**. Funds remain held until definitive resolution via retry queries, async webhook callback, or night reconciliation.

---

## 5. User Stories & Acceptance Criteria (US-01 to US-28)

### US-01: Customer Registration & Tier-1 Basic Profile Setup
**Identifier:** US-01  
**Mapped Requirement:** FR-1  
**Priority:** Must Have  
**Primary Actor:** New Retail Customer  

**Story:**  
As a new customer,  
I want to register for a PayLink account by providing my unique Egyptian mobile number, full legal name, and secure credentials,  
So that I receive an active digital wallet initialized with a `Basic` verification level and standard payment limits.

**Acceptance Criteria:**
- **Scenario 1: Successful Basic Registration**
  - **Given** an unregistered mobile number `+201012345678` and valid user profile information,
  - **When** the registration request is submitted to the account service,
  - **Then** a new user account is created with `verification_level = "BASIC"`,
  - **And** an associated wallet is initialized with `available_balance = 0.00 EGP` and `held_balance = 0.00 EGP`,
  - **And** the customer's daily limit is established as 5,000.00 EGP.
- **Scenario 2: Duplicate Phone Number Rejection**
  - **Given** an existing customer account already registered with mobile number `+201012345678`,
  - **When** a new registration request is submitted with the same phone number,
  - **Then** the registration is rejected with HTTP 409 Conflict and error message `"Mobile number already registered"`,
  - **And** no duplicate wallet or ledger records are generated.
- **Scenario 3: Input Validation Constraints**
  - **Given** registration payloads missing required fields or containing malformed phone numbers,
  - **When** the client submits the payload,
  - **Then** the system rejects the request with HTTP 422 Unprocessable Entity detailing the specific schema violations.

---

### US-02: Account Verification Upgrade & KYC Limits Increase
**Identifier:** US-02  
**Mapped Requirement:** FR-2  
**Priority:** Should Have  
**Primary Actor:** Registered Basic Customer  

**Story:**  
As a customer with a Basic account,  
I want to submit my Egyptian National Identification Number (NID) for verification,  
So that my account is upgraded to `Verified`, expanding my daily transaction ceiling from 5,000.00 EGP to 30,000.00 EGP.

**Acceptance Criteria:**
- **Scenario 1: Successful Verification Upgrade**
  - **Given** a customer in `BASIC` tier with a valid 14-digit Egyptian National ID,
  - **When** the customer submits their verification request,
  - **Then** the system updates the customer tier to `VERIFIED`,
  - **And** the account's daily cumulative payment limit is immediately recalculated to 30,000.00 EGP,
  - **And** an audit log entry recording the tier transition is created.
- **Scenario 2: Idempotent Verification Attempt**
  - **Given** a customer already in `VERIFIED` tier,
  - **When** another verification request is submitted,
  - **Then** the system returns HTTP 200 OK indicating the account is already verified without modifying limits or audit timestamps.
- **Scenario 3: Invalid National Identification Number**
  - **Given** a submission with an invalid NID (non-14 digits or failing date-of-birth checksum),
  - **When** the verification is evaluated,
  - **Then** the request is rejected with HTTP 400 Bad Request, leaving the account at `BASIC` tier.

---

### US-03: Real-Time Wallet Balance & Transaction History View
**Identifier:** US-03  
**Mapped Requirement:** FR-3  
**Priority:** Must Have  
**Primary Actor:** Customer / Agent  

**Story:**  
As a PayLink wallet holder,  
I want to view my current available balance, actively held balance, and chronological ledger transaction history,  
So that I have full transparency regarding my liquidity and historical bill settlements.

**Acceptance Criteria:**
- **Scenario 1: Accurate Balance Breakdown with Active Holds**
  - **Given** a wallet with a 500.00 EGP deposit and an active pre-authorization hold of 120.00 EGP,
  - **When** the wallet balance endpoint is requested,
  - **Then** the response returns `available_balance = 380.00 EGP` and `held_balance = 120.00 EGP`,
  - **And** total funds in custody reflect exactly `500.00 EGP`.
- **Scenario 2: Chronological Paginated Transaction Statement**
  - **Given** a customer with multiple historical ledger movements (top-ups, bill settlements, fee allocations),
  - **When** requesting transaction history with pagination parameters `limit=20, page=1`,
  - **Then** the system returns ledger movements ordered by descending timestamp,
  - **And** each entry details `transaction_id`, `amount`, `direction (CREDIT/DEBIT)`, `type`, `reference_id`, and `running_balance`.

---

### US-04: Digital Wallet Top-Up via Card Simulation & Agent Cash
**Identifier:** US-04  
**Mapped Requirement:** FR-4  
**Priority:** Must Have  
**Primary Actor:** Customer / Agent  

**Story:**  
As a wallet holder,  
I want to deposit funds into my PayLink wallet using a simulated payment card or by handing physical cash to an authorized retail agent,  
So that my available wallet balance increases to allow utility bill payments.

**Acceptance Criteria:**
- **Scenario 1: Successful Simulated Card Top-Up**
  - **Given** a customer wallet with available balance 100.00 EGP,
  - **When** a top-up of 250.00 EGP is executed via simulated payment card with an approved authorization token,
  - **Then** the wallet's `available_balance` increases to exactly 350.00 EGP,
  - **And** a corresponding credit ledger entry is immutably recorded.
- **Scenario 2: Agent Cash Top-Up Deposit**
  - **Given** an authorized agent performing an in-person cash collection of 400.00 EGP for a customer,
  - **When** the agent submits the deposit transaction,
  - **Then** 400.00 EGP is credited to the customer's wallet ledger,
  - **And** the customer receives instant notification of the credited funds.
- **Scenario 3: Enforcement of Minimum Top-Up Amount**
  - **Given** a top-up request with an amount of 3.00 EGP (below BR-03 minimum of 5.00 EGP),
  - **When** submitted to the API,
  - **Then** the request is rejected with HTTP 400 Bad Request indicating minimum transaction size is 5.00 EGP.

---

### US-05: Double-Entry Immutable Ledger Recording
**Identifier:** US-05  
**Mapped Requirement:** FR-5  
**Priority:** Must Have  
**Primary Actor:** Financial Ledger Engine / Auditor  

**Story:**  
As the core accounting engine,  
I want every money movement to be stored as an immutable, append-only double-entry ledger record,  
So that current balances are mathematically computed from historical ledger entries and direct balance mutation is prohibited.

**Acceptance Criteria:**
- **Scenario 1: Balanced Ledger Entry Generation**
  - **Given** any transaction involving fund movement (e.g., wallet top-up of 100.00 EGP),
  - **When** the transaction commits,
  - **Then** two balancing ledger postings are written: Debit System Cash Clearing Account (100.00 EGP) and Credit Customer Wallet Liability Account (100.00 EGP),
  - **And** the net sum of all debits and credits in the transaction equals zero.
- **Scenario 2: Derived Balance Consistency Check**
  - **Given** an arbitrary customer wallet,
  - **When** an automated integrity audit sums all historical ledger postings for this wallet,
  - **Then** the computed sum matches the wallet's cached balance with zero discrepancy.
- **Scenario 3: Immutability and Prohibited Direct Mutation**
  - **Given** an existing committed ledger record,
  - **When** an `UPDATE` or `DELETE` SQL statement is attempted on the `ledger_entries` table,
  - **Then** the database layer rejects the operation (via trigger/privilege restrictions), preserving full historical auditability.

---

### US-06: Administrative Biller and Service Catalog Management
**Identifier:** US-06  
**Mapped Requirement:** FR-6  
**Priority:** Must Have  
**Primary Actor:** PayLink System Administrator  

**Story:**  
As a system administrator,  
I want to register new billers, configure specific biller services, and toggle operational availability flags,  
So that the system can dynamically manage utility offerings without modifying core source code or taking offline downtime.

**Acceptance Criteria:**
- **Scenario 1: Creating a New Biller & Associated Service**
  - **Given** valid administrative credentials,
  - **When** posting a new biller entity (`ElectroCo`, code `ELEC_CAIRO`) with an electricity service requiring a 10-digit `meter_number`,
  - **Then** the biller and service are saved in the catalog with status `ACTIVE`,
  - **And** the service becomes immediately discoverable in customer biller listings.
- **Scenario 2: Disabling a Biller Service for Maintenance**
  - **Given** an active service experiencing upstream technical outages,
  - **When** the administrator sets `is_active = false` for that service,
  - **Then** subsequent customer inquiry or payment requests for this service are immediately rejected with HTTP 503 Service Unavailable,
  - **And** all other billers remain entirely unaffected.

---

### US-07: Public Biller Catalog Discovery & Input Validation Schemas
**Identifier:** US-07  
**Mapped Requirement:** FR-7  
**Priority:** Must Have  
**Primary Actor:** Retail Customer / Client App  

**Story:**  
As a customer,  
I want to browse the directory of available utility billers and retrieve their required parameter schemas,  
So that the client application can render the appropriate form fields (e.g., meter number, mobile MSISDN, landline number).

**Acceptance Criteria:**
- **Scenario 1: Catalog Query Filters Inactive Providers**
  - **Given** a catalog containing 4 active services and 1 disabled service,
  - **When** a customer calls `GET /api/v1/billers`,
  - **Then** the response returns only the 4 active services with their display titles, icons, and categories.
- **Scenario 2: Metadata Schema Delivery for Field Validation**
  - **Given** a request for `GET /api/v1/billers/electroco/services/electricity`,
  - **When** the endpoint responds,
  - **Then** it includes field validation rules: `{ "field": "meter_number", "type": "regex", "pattern": "^[0-9]{10}$", "required": true }`,
  - **And** client applications can validate input formats prior to inquiry submission.

---

### US-08: Real-Time Biller Debt Inquiry & Fee Breakdown Preview
**Identifier:** US-08  
**Mapped Requirement:** FR-8  
**Priority:** Must Have  
**Primary Actor:** Retail Customer  

**Story:**  
As a customer,  
I want to query my outstanding bill balance using my account/meter identifier and view an itemized breakdown of the bill amount, PayLink service fee, and total payable,  
So that I know exactly how much will be deducted from my wallet before authorizing payment.

**Acceptance Criteria:**
- **Scenario 1: Successful Inquiry with Transparent Fee Breakdown**
  - **Given** a valid meter number `1234567890` querying `ElectroCo`,
  - **When** the inquiry endpoint is called,
  - **Then** the upstream adapter returns bill due amount `350.00 EGP`,
  - **And** PayLink computes the fixed electricity fee `2.50 EGP` (BR-04),
  - **And** the customer response presents: `bill_amount: 350.00`, `service_fee: 2.50`, `total_amount: 352.50 EGP`, along with an inquiry reference token.
- **Scenario 2: Inquiry for Invalid Reference Number**
  - **Given** an invalid or nonexistent customer meter number submitted to `AquaCo`,
  - **When** the biller returns an inquiry error code,
  - **Then** PayLink maps the provider error to HTTP 404 Not Found with message `"Bill reference not found with provider"`.
- **Scenario 3: Zero-Fee Promotion Period Application**
  - **Given** an active fee promotion for `ElectroCo` (BR-07),
  - **When** an inquiry is performed,
  - **Then** the service fee calculates to `0.00 EGP`, and total equals `350.00 EGP`.

---

### US-09: Wallet-Funded Bill Payment Initiation
**Identifier:** US-09  
**Mapped Requirement:** FR-9  
**Priority:** Must Have  
**Primary Actor:** Retail Customer  

**Story:**  
As an authenticated customer,  
I want to pay a verified bill using the available funds in my PayLink wallet,  
So that my utility account is settled without needing credit cards or physical cash.

**Acceptance Criteria:**
- **Scenario 1: Successful Payment Execution**
  - **Given** an active customer wallet with `available_balance = 500.00 EGP` and an inquiry for 352.50 EGP (inclusive of fee),
  - **When** the payment request is submitted,
  - **Then** the payment is created in `Initiated` state and progresses through `FundsHeld` to `Completed`,
  - **And** the customer's `available_balance` settles to `147.50 EGP`,
  - **And** the customer receives a confirmation receipt with a unique transaction reference.
- **Scenario 2: Insufficient Available Funds Rejection**
  - **Given** a customer wallet with `available_balance = 200.00 EGP` attempting a 352.50 EGP payment,
  - **When** the payment request is evaluated,
  - **Then** the payment transitions immediately to `Rejected`,
  - **And** HTTP 400 Bad Request is returned with `"Insufficient available wallet balance"`,
  - **And** zero ledger entries or holds are placed.
- **Scenario 3: Single Payment Limit Bounds Enforcement**
  - **Given** a bill payment request for 11,000.00 EGP (exceeding BR-03 max of 10,000.00 EGP),
  - **When** evaluated by the payment service,
  - **Then** the transaction is rejected with error code `"EXCEEDS_MAXIMUM_PAYMENT_LIMIT"`.

---

### US-10: Strict Idempotency Handling for Payment Requests
**Identifier:** US-10  
**Mapped Requirement:** FR-10, Hard Case #1  
**Priority:** Must Have  
**Primary Actor:** Mobile App / API Client  

**Story:**  
As an API client,  
I want to supply a unique `Idempotency-Key` header with payment requests,  
So that network drops or client retries guarantee exactly-once processing, returning the original response without duplicate wallet charges.

**Acceptance Criteria:**
- **Scenario 1: Identical Retried Request Returns Cached Result (Hard Case #1)**
  - **Given** a payment of 352.50 EGP successfully completed with `Idempotency-Key: idemp-sec-101`,
  - **When** a duplicate request with the identical key and payload arrives 3 seconds later,
  - **Then** the system detects the existing completed key,
  - **And** returns the original HTTP 200/201 response and transaction reference,
  - **And** no secondary hold, ledger debit, or biller invocation is triggered.
- **Scenario 2: Concurrent In-Flight Deduplication Lock**
  - **Given** two identical payment requests with `Idempotency-Key: idemp-sec-102` arriving concurrently within milliseconds,
  - **When** the first request acquires an atomic distributed lock on the key,
  - **Then** the second request waits for lock resolution or returns HTTP 409 Conflict / In-Progress,
  - **And** only a single financial charge is processed.
- **Scenario 3: Key Reuse with Divergent Payload Conflict**
  - **Given** an existing key `idemp-sec-103` registered for payment of 100.00 EGP to `ElectroCo`,
  - **When** another request arrives using `idemp-sec-103` but requesting 200.00 EGP or targeting `AquaCo`,
  - **Then** the system rejects the call with HTTP 422/409 Conflict indicating payload mismatch for the specified idempotency key.

---

### US-11: Payment State Machine & Deterministic Transitions
**Identifier:** US-11  
**Mapped Requirement:** FR-11  
**Priority:** Must Have  
**Primary Actor:** Core Payment Engine  

**Story:**  
As the PayLink payment engine,  
I want the payment entity to strictly follow the defined state machine lifecycle and reject any invalid or out-of-order state transitions,  
So that the financial integrity of transactions is completely deterministic.

**Acceptance Criteria:**
- **Scenario 1: Valid Sequential Transition Path**
  - **Given** a new payment initiated by a customer,
  - **When** the payment processes normally,
  - **Then** it transitions strictly through: `Initiated` -> `FundsHeld` -> `SentToBiller` -> `Completed`.
- **Scenario 2: Illegal Direct State Jump Prevention**
  - **Given** a payment currently in `Initiated` state,
  - **When** an erroneous internal event attempts to mark it `Completed` without passing through `FundsHeld` and `SentToBiller`,
  - **Then** the state transition throws an `IllegalStateTransitionException`,
  - **And** the transaction rolls back cleanly.
- **Scenario 3: Terminal State Immutability**
  - **Given** a payment that has reached `Completed`, `Rejected`, or `Refunded`,
  - **When** any subsequent event or retry tries to alter the payment state,
  - **Then** the state update is rejected as terminal states cannot be transitioned out of.

---

### US-12: Pre-Authorization Funds Reservation (Available-to-Held Balance)
**Identifier:** US-12  
**Mapped Requirement:** FR-12, Hard Case #4  
**Priority:** Must Have  
**Primary Actor:** Payment Orchestrator / Wallet Service  

**Story:**  
As the payment orchestrator,  
I want to move the total payment amount (bill + fee) from the customer's available balance to held balance prior to calling the biller adapter,  
So that funds are strictly reserved and concurrent payment attempts cannot overdraw the wallet.

**Acceptance Criteria:**
- **Scenario 1: Pre-Authorization Fund Reservation**
  - **Given** a customer wallet with `available_balance = 400.00 EGP` and `held_balance = 0.00 EGP`,
  - **When** a bill payment for 352.50 EGP passes fraud and limit checks,
  - **Then** the payment transitions from `Initiated` to `FundsHeld`,
  - **And** the wallet updates atomically to `available_balance = 47.50 EGP` and `held_balance = 352.50 EGP`,
  - **And** only after the hold succeeds is the external biller adapter invoked.
- **Scenario 2: Concurrent Payments Competing for Balance (Hard Case #4)**
  - **Given** a wallet with exactly 400.00 EGP available balance,
  - **When** two payment requests of 300.00 EGP each arrive at the exact same millisecond,
  - **Then** the database row-level locking ensures Payment A locks the row and reserves 300.00 EGP (leaving 100.00 EGP available),
  - **And** Payment B attempts reservation, finds available funds (100.00 EGP) insufficient, and transitions to `Rejected`,
  - **And** the wallet balance never goes negative.

---

### US-13: Biller Rejection Handling & Immediate Hold Release
**Identifier:** US-13  
**Mapped Requirement:** FR-12, Hard Case #3  
**Priority:** Must Have  
**Primary Actor:** Payment Orchestrator  

**Story:**  
As a customer whose payment was rejected by the external biller (e.g., due to an overpayment restriction or invalid meter status),  
I want my held money to be immediately released back to my available balance and the payment marked Refunded,  
So that my funds are not locked due to an upstream biller error.

**Acceptance Criteria:**
- **Scenario 1: Immediate Hold Compensation on Biller Error (Hard Case #3)**
  - **Given** a payment of 150.00 EGP in `SentToBiller` state with 150.00 EGP held in the customer's wallet,
  - **When** the biller (e.g., `AquaCo`) responds with an error code rejecting the payment,
  - **Then** the payment transitions from `SentToBiller` to `Failed`,
  - **And** the compensation handler immediately releases the hold: `held_balance` decreases by 150.00 EGP and `available_balance` increases by 150.00 EGP,
  - **And** the payment state transitions to `Refunded`,
  - **And** an SMS notification is dispatched with the clear refusal reason.
- **Scenario 2: Reversal of Ledger Hold Entry**
  - **Given** a payment transitioning to `Refunded`,
  - **When** the compensation completes,
  - **Then** an explicit compensating ledger entry is recorded in the double-entry journal referencing the original hold transaction.

---

### US-14: Biller Timeout Handling, Unknown State & Hold Retention
**Identifier:** US-14  
**Mapped Requirement:** FR-13, Hard Case #2  
**Priority:** Must Have  
**Primary Actor:** Payment Orchestrator / Biller Integration  

**Story:**  
As the payment orchestrator,  
When an external biller does not reply within the 10.00-second network timeout threshold,  
I want to transition the payment to `Unknown` while retaining the hold on customer funds,  
So that PayLink does not prematurely refund money that the biller may have already charged.

**Acceptance Criteria:**
- **Scenario 1: Timeout Triggers Unknown Transition & Preserves Hold (Hard Case #2)**
  - **Given** a payment sent to `ElectroCo` in `SentToBiller` state with 352.50 EGP held,
  - **When** the biller call exceeds 10.00 seconds without an HTTP response,
  - **Then** the client connection is terminated with a timeout exception,
  - **And** the payment transitions from `SentToBiller` to `Unknown`,
  - **And** the customer's 352.50 EGP **remains in held balance**,
  - **And** the customer is notified that the payment is being processed and status will update shortly.
- **Scenario 2: Absolute Prohibition of Auto-Refund from Unknown**
  - **Given** a payment in `Unknown` state,
  - **When** evaluating automatic failure rules,
  - **Then** the system strictly prohibits immediate automatic refund,
  - **And** queues the transaction for the 3-phase status query retry rule (after 1, 5, and 15 minutes) or night settlement reconciliation.

---

### US-15: Multi-Protocol Biller Adapter Integration
**Identifier:** US-15  
**Mapped Requirement:** FR-15, Hard Case #3, Hard Case #8  
**Priority:** Must Have  
**Primary Actor:** Biller Integration Module / Payment Orchestrator  

**Story:**  
As the payment orchestrator,  
I want every biller to be reached through one adapter that hides its protocol, field names and error codes,  
So that PayLink supports ElectroCo (REST/JSON), AquaCo (XML over HTTP) and TopUpNet (asynchronous REST/JSON) without the rest of the system knowing how each one works.

**Acceptance Criteria:**
- **Scenario 1: Same Orchestrator Call, Different Biller Protocols**
  - **Given** active billers ElectroCo, AquaCo and TopUpNet registered in the catalog,
  - **When** the orchestrator requests an inquiry or a payment through the common biller interface,
  - **Then** each adapter translates the request into its own format (JSON for ElectroCo, XML for AquaCo, JSON with callback URL for TopUpNet),
  - **And** every adapter returns the same internal result model (`CONFIRMED`, `REFUSED`, `PENDING`, `NO_ANSWER`) with a normalized reason code.
- **Scenario 2: Biller Error Code Mapped to a Clear Failure (Hard Case #3)**
  - **Given** a payment in `SentToBiller` to AquaCo,
  - **When** AquaCo answers with an error code (for example because the amount is above the bill amount),
  - **Then** the adapter maps the AquaCo code to a normalized reason,
  - **And** the payment transitions to `Failed`, the hold is released and the customer receives the clear reason (see US-13 and US-23).
- **Scenario 3: Live Biller Timeout**
  - **Given** a live biller (ElectroCo or AquaCo) that does not answer,
  - **When** 10 seconds pass,
  - **Then** the adapter reports `NO_ANSWER` and the payment becomes `Unknown` (see US-14),
  - **And** the adapter itself never decides to refund.
- **Scenario 4: One Biller Down, Others Unaffected**
  - **Given** AquaCo is failing or not answering,
  - **When** customers pay ElectroCo and TopUpNet at the same time,
  - **Then** those payments complete normally,
  - **And** no request to AquaCo blocks the processing of other billers.
- **Scenario 5: Adding a New Biller (Hard Case #8)**
  - **Given** a new biller with its own protocol,
  - **When** the team adds one new adapter and one configuration entry,
  - **Then** the biller is usable end to end,
  - **And** no existing module (Accounts and Wallet, Payment Processing, Fees, Notifications) is modified.
- **Scenario 6 (Could): NetCo Batch Biller**
  - **Given** NetCo has no live inquiry and works with a daily CSV file,
  - **When** NetCo support is implemented,
  - **Then** payments are collected into one file per day and results are read from the result file next morning,
  - **And** the payment stays in `SentToBiller` until the result is read.

---

### US-16: TopUpNet Asynchronous Callback Handling
**Identifier:** US-16  
**Mapped Requirement:** FR-14, Hard Case #6  
**Priority:** Must Have  
**Primary Actor:** TopUpNet (external biller) / Biller Integration Module  

**Story:**  
As the payment orchestrator,  
I want to accept TopUpNet's later "success" or "failed" callback and ignore repeated callbacks,  
So that each top-up payment completes or fails exactly once even if the biller calls twice.

**Acceptance Criteria:**
- **Scenario 1: Accepted First, Final Result by Callback**
  - **Given** a mobile top-up payment in `SentToBiller` and TopUpNet answered `accepted`,
  - **When** TopUpNet later calls the callback URL with `success`,
  - **Then** the payment transitions to `Completed`,
  - **And** the held funds become a final charge, the fee is credited and notifications are sent.
- **Scenario 2: Failed Callback**
  - **Given** a payment in `SentToBiller` waiting for a callback,
  - **When** TopUpNet calls back with `failed`,
  - **Then** the payment transitions to `Failed`, the hold is released and the payment becomes `Refunded` (same path as US-13).
- **Scenario 3: Duplicate Callback Ignored (Hard Case #6)**
  - **Given** a payment already `Completed` by a `success` callback,
  - **When** TopUpNet sends the same `success` callback a second time,
  - **Then** the payment is not changed, no second ledger entry or fee entry is created,
  - **And** the duplicate is logged and the endpoint still answers with a success status so the biller stops retrying.
- **Scenario 4: Late Callback for an Unknown Payment**
  - **Given** a payment in `Unknown` state,
  - **When** a valid callback arrives,
  - **Then** the payment moves to `Completed` on `success` or to `Failed` on `failed`, as allowed in Section 2.5.
- **Scenario 5: Callback with Unknown Reference**
  - **Given** a callback carrying a payment reference that does not exist,
  - **When** the callback endpoint receives it,
  - **Then** no payment is changed and the event is logged for support review.

---

### US-17: Service Fee Calculation and Promotion Window
**Identifier:** US-17  
**Mapped Requirement:** FR-16  
**Priority:** Must Have  
**Primary Actor:** Fees and Commissions Module  

**Story:**  
As a customer,  
I want the service fee to be calculated correctly for each type of biller and to be zero during a promotion,  
So that the total I see at inquiry is exactly what I pay.

**Acceptance Criteria:**
- **Scenario 1: Fixed Fee for Electricity and Water**
  - **Given** a bill of 350.00 EGP for ElectroCo or AquaCo,
  - **When** the fee is calculated,
  - **Then** the fee is 2.50 EGP and the total is 352.50 EGP.
- **Scenario 2: Percentage Fee with Minimum for Mobile Top-Up**
  - **Given** TopUpNet payments of 200.00 EGP and 50.00 EGP,
  - **When** fees are calculated,
  - **Then** the fee for 200.00 EGP is 3.00 EGP (1.5%),
  - **And** the fee for 50.00 EGP is 1.00 EGP because 1.5% (0.75 EGP) is below the 1 EGP minimum.
- **Scenario 3: Tiered Fee for Internet**
  - **Given** NetCo bills of 200.00 EGP and 200.01 EGP,
  - **When** fees are calculated,
  - **Then** the fee for 200.00 EGP is 2.00 EGP and the fee for 200.01 EGP is 4.00 EGP.
- **Scenario 4: Promotion Period for One Biller**
  - **Given** a promotion configured for one biller with a start date and an end date,
  - **When** a payment for that biller is quoted inside the period,
  - **Then** the fee is 0.00 EGP,
  - **And** payments for other billers, or for the same biller outside the dates, keep their normal fee.
- **Scenario 5: Exact Decimal Arithmetic**
  - **Given** any percentage fee that produces more than two decimal places,
  - **When** the fee is calculated,
  - **Then** exact decimal types are used (never floating point) and the result is rounded using the configured rounding mode (see Section 7, Ambiguity 11).

---

### US-18: Agent-Assisted Payment and Commission
**Identifier:** US-18  
**Mapped Requirement:** FR-17  
**Priority:** Should Have  
**Primary Actor:** Retail Agent  

**Story:**  
As an agent with a PayLink terminal,  
I want to pay a bill on behalf of a customer and earn a commission when the payment completes,  
So that I am paid for serving customers who prefer to pay in a shop.

**Acceptance Criteria:**
- **Scenario 1: Commission on Completed Payment**
  - **Given** an agent-assisted payment with a service fee of 2.50 EGP,
  - **When** the payment reaches `Completed`,
  - **Then** 1.00 EGP (40% of the fee) is credited to the agent's wallet in the same atomic transaction,
  - **And** a ledger entry and an audit record are created for the commission.
- **Scenario 2: No Commission Without Completion**
  - **Given** an agent-assisted payment that ends in `Rejected`, `Failed` or is still `Unknown`,
  - **When** the state is evaluated,
  - **Then** no commission entry exists.
- **Scenario 3: Late Completion from Unknown**
  - **Given** an agent-assisted payment that moves from `Unknown` to `Completed` after a retry, callback or reconciliation,
  - **When** the transition happens,
  - **Then** the commission is credited once at that moment.
- **Scenario 4: Promotion Means Zero Commission**
  - **Given** an agent-assisted payment during a zero-fee promotion,
  - **When** the payment completes,
  - **Then** the commission is 0.00 EGP and no commission ledger entry is written.
- **Scenario 5: Only Agents Can Use the Agent Flow**
  - **Given** a normal customer account,
  - **When** it tries to submit a payment as an agent,
  - **Then** the request is rejected with HTTP 403.

---

### US-19: Payment Amount and Daily Limit Enforcement
**Identifier:** US-19  
**Mapped Requirement:** FR-18  
**Priority:** Must Have  
**Primary Actor:** Payment Orchestrator / Fraud Checks Module  

**Story:**  
As PayLink,  
I want payments below the minimum, above the maximum, or above the account's daily limit to be rejected with a clear reason,  
So that customers and the company are protected by the configured limits.

**Acceptance Criteria:**
- **Scenario 1: Single Payment Below Minimum**
  - **Given** a payment of 4.99 EGP,
  - **When** it is evaluated,
  - **Then** the payment is `Rejected` with reason `BELOW_MINIMUM_PAYMENT_AMOUNT` and no hold is placed.
- **Scenario 2: Single Payment Bounds Are Inclusive**
  - **Given** payments of exactly 5.00 EGP and exactly 10,000.00 EGP,
  - **When** they are evaluated,
  - **Then** the single-payment check passes for both, and 10,000.01 EGP is rejected with `EXCEEDS_MAXIMUM_PAYMENT_LIMIT` (consistent with US-09).
- **Scenario 3: Daily Limit for Basic Account**
  - **Given** a `BASIC` customer who has already paid 4,800.00 EGP today,
  - **When** a new payment of 300.00 EGP is submitted,
  - **Then** the payment is `Rejected` with reason `DAILY_LIMIT_EXCEEDED`,
  - **And** the customer sees the remaining daily allowance (200.00 EGP).
- **Scenario 4: Daily Limit for Verified Account**
  - **Given** a `VERIFIED` customer who has paid 29,000.00 EGP today,
  - **When** a payment of 1,000.00 EGP is submitted,
  - **Then** it passes the daily limit (total exactly 30,000.00 EGP), and a further 0.01 EGP would be rejected.
- **Scenario 5: Rejected Payments Do Not Use the Allowance**
  - **Given** a payment rejected by any check,
  - **When** the daily total is computed,
  - **Then** the rejected amount is not counted.

---

### US-20: Velocity Fraud Check and Temporary Block
**Identifier:** US-20  
**Mapped Requirement:** FR-19  
**Priority:** Should Have  
**Primary Actor:** Fraud Checks Module  

**Story:**  
As PayLink,  
I want an account that makes more than 5 payments in 60 seconds to be blocked for 10 minutes,  
So that automated abuse and stolen-session attacks are stopped quickly.

**Acceptance Criteria:**
- **Scenario 1: Sixth Payment in 60 Seconds Triggers Block**
  - **Given** an account that submitted 5 payments within the last 60 seconds,
  - **When** a 6th payment arrives inside the same 60-second window,
  - **Then** the 6th payment is `Rejected` with reason `VELOCITY_LIMIT_EXCEEDED`,
  - **And** the account is blocked for 10 minutes and the block is written to the audit log.
- **Scenario 2: Exactly 5 Payments Are Allowed**
  - **Given** an account that makes 5 payments within 60 seconds,
  - **When** the 5th payment is evaluated,
  - **Then** it passes the velocity check and the account is not blocked.
- **Scenario 3: Payments During the Block**
  - **Given** an account in a 10-minute velocity block,
  - **When** any payment is submitted,
  - **Then** it is `Rejected` with reason `ACCOUNT_BLOCKED`.
- **Scenario 4: Block Expires Automatically**
  - **Given** a velocity block that started 10 minutes ago,
  - **When** a new payment is submitted,
  - **Then** the account is allowed to pay again without support action.
- **Scenario 5: Replays Do Not Count**
  - **Given** a request repeated with the same idempotency key (US-10),
  - **When** the velocity counter is updated,
  - **Then** the replay is not counted as a new payment.
- **Scenario 6: Ordered Chain of Checks**
  - **Given** a payment entering fraud checks,
  - **When** the checks run,
  - **Then** they run as a chain (blocked account, velocity, amount and daily limit) and stop at the first failure with a single clear reason.

---

### US-21: Support Payment Search and Full History
**Identifier:** US-21  
**Mapped Requirement:** FR-20  
**Priority:** Must Have  
**Primary Actor:** PayLink Support Employee  

**Story:**  
As a support employee,  
I want to search a payment by its reference and see its complete history,  
So that I can explain to a customer exactly what happened, especially for `Unknown` or `Failed` payments.

**Acceptance Criteria:**
- **Scenario 1: Search by Payment Reference**
  - **Given** an existing payment reference,
  - **When** support searches for it,
  - **Then** the response shows the current state, amounts (bill, fee, total), biller, customer, agent (if any) and the biller reference.
- **Scenario 2: Full State and Money History**
  - **Given** a payment that went `Initiated` -> `FundsHeld` -> `SentToBiller` -> `Unknown` -> `Completed`,
  - **When** support opens its history,
  - **Then** every state change is listed in order with timestamp and cause (timeout, retry, callback or reconciliation),
  - **And** related ledger entries, retries and notification attempts are shown.
- **Scenario 3: Reference Not Found**
  - **Given** a reference that does not exist,
  - **When** support searches,
  - **Then** HTTP 404 is returned with a clear message.
- **Scenario 4: Role Restriction**
  - **Given** a normal customer or agent account,
  - **When** it calls the support search endpoint,
  - **Then** the request is rejected with HTTP 403, and every support search is audit logged.

---

### US-22: Support Account Block and Unblock
**Identifier:** US-22  
**Mapped Requirement:** FR-21  
**Priority:** Should Have  
**Primary Actor:** PayLink Support Employee  

**Story:**  
As a support employee,  
I want to block and unblock a customer account,  
So that I can stop suspicious activity and restore service once it is resolved.

**Acceptance Criteria:**
- **Scenario 1: Manual Block**
  - **Given** an active account and a support employee with a written reason,
  - **When** support blocks the account,
  - **Then** the account status becomes `BLOCKED` and new payments are `Rejected` with reason `ACCOUNT_BLOCKED`,
  - **And** the block is recorded in the audit log with who, when and why.
- **Scenario 2: Payments Already in Progress Are Not Cancelled**
  - **Given** a payment in `FundsHeld`, `SentToBiller` or `Unknown` when the account is blocked,
  - **When** the block is applied,
  - **Then** the in-flight payment continues its normal life cycle and no hold is released by the block itself.
- **Scenario 3: Unblock**
  - **Given** a blocked account,
  - **When** support unblocks it,
  - **Then** the account can pay again and the unblock is audit logged.
- **Scenario 4: Unblock Also Clears a Velocity Block**
  - **Given** an account in a 10-minute velocity block (US-20),
  - **When** support unblocks it,
  - **Then** the block ends immediately.
- **Scenario 5: Reason Required**
  - **Given** a block or unblock request without a reason,
  - **When** it is submitted,
  - **Then** it is rejected with HTTP 422.

---

### US-23: Payment Notifications with Retry and Undelivered Status
**Identifier:** US-23  
**Mapped Requirement:** FR-22, FR-23, Hard Case #5  
**Priority:** Must Have (notification on completion/failure), Should Have (retry rule)  
**Primary Actor:** Notifications Module  

**Story:**  
As a customer,  
I want an SMS and a push message when my payment completes or fails, and I want PayLink to retry if a message cannot be sent,  
So that I always know the result of my payment even when a provider is temporarily down.

**Acceptance Criteria:**
- **Scenario 1: Notification on Completion**
  - **Given** a payment that reaches `Completed`,
  - **When** the state change is committed,
  - **Then** an SMS and a push notification are sent from a template containing the reference, biller and total.
- **Scenario 2: Notification on Failure with Clear Reason**
  - **Given** a payment that reaches `Failed` or `Rejected`,
  - **When** the state change is committed,
  - **Then** the customer receives a message with the reason in plain language.
- **Scenario 3: Notification for Unknown**
  - **Given** a payment that enters `Unknown`,
  - **When** the state change is committed,
  - **Then** the customer is told the payment is being processed (consistent with US-14).
- **Scenario 4: SMS Provider Down (Hard Case #5)**
  - **Given** the SMS provider is unavailable when a payment completes,
  - **When** the SMS send fails,
  - **Then** the payment stays `Completed` and is not affected,
  - **And** the SMS is retried 3 times,
  - **And** after the third failed retry the message is marked `UNDELIVERED`.
- **Scenario 5: Channels Are Independent**
  - **Given** the SMS fails but push works,
  - **When** notifications are sent,
  - **Then** the push is delivered normally and only the SMS enters the retry flow.
- **Scenario 6: Delivery Status Visible**
  - **Given** any notification attempt,
  - **When** support opens the payment history (US-21),
  - **Then** each attempt shows channel, status (`SENT`, `RETRYING`, `UNDELIVERED`) and time.

---

### US-24: Runtime Configuration of Fees and Limits
**Identifier:** US-24  
**Mapped Requirement:** FR-24  
**Priority:** Should Have  
**Primary Actor:** System Administrator  

**Story:**  
As an administrator,  
I want to change fee values, limits, the promotion period and other business rule values without redeploying,  
So that business changes do not need a new software release.

**Acceptance Criteria:**
- **Scenario 1: Change a Fee Value**
  - **Given** the electricity fee is 2.50 EGP,
  - **When** an admin changes it to 3.00 EGP through the admin API,
  - **Then** new inquiries use 3.00 EGP without restarting or redeploying the application.
- **Scenario 2: Change Limits**
  - **Given** an admin updates the basic daily limit or the single-payment maximum,
  - **When** the change is saved,
  - **Then** the next payment is checked against the new values.
- **Scenario 3: Configure a Promotion Period**
  - **Given** an admin sets a promotion with biller, start date and end date,
  - **When** the dates are valid (start before end),
  - **Then** the promotion is stored, and an invalid range is rejected with HTTP 422.
- **Scenario 4: In-Flight Payments Keep Their Quoted Fee**
  - **Given** a payment already quoted at inquiry,
  - **When** the fee setting changes before the payment is submitted,
  - **Then** the payment uses the fee stored with its inquiry reference (see Section 7, Ambiguity 11).
- **Scenario 5: Invalid Values and Audit**
  - **Given** a negative fee or a minimum payment greater than the maximum,
  - **When** the admin saves it,
  - **Then** the change is rejected,
  - **And** every accepted change stores old value, new value, admin and time in the audit log.
- **Scenario 6: Only Admins**
  - **Given** a non-admin account,
  - **When** it tries to change configuration,
  - **Then** the request is rejected with HTTP 403.

---

### US-25: Audit Logging of Money Movements and Admin Actions
**Identifier:** US-25  
**Mapped Requirement:** FR-25  
**Priority:** Must Have  
**Primary Actor:** Compliance Auditor / System  

**Story:**  
As an auditor,  
I want every money movement and every administrative action to be recorded with who, when and why,  
So that PayLink can prove what happened to any amount of money.

**Acceptance Criteria:**
- **Scenario 1: Every Money Movement Is Audited**
  - **Given** any ledger posting (top-up, hold, release, charge, fee, commission, refund),
  - **When** the posting is committed,
  - **Then** an audit record exists with actor, UTC timestamp, action, reason and the related payment or transaction reference.
- **Scenario 2: Admin and Support Actions Are Audited**
  - **Given** an action such as biller change, configuration change, account block or unblock, refund approval,
  - **When** it is executed,
  - **Then** an audit record is written with the acting user and the reason.
- **Scenario 3: Audit Is Part of the Same Transaction**
  - **Given** a money movement is committed,
  - **When** the audit record cannot be written,
  - **Then** the whole transaction is rolled back, so no money movement exists without its audit record.
- **Scenario 4: Audit Records Cannot Be Changed**
  - **Given** an existing audit record,
  - **When** an update or delete is attempted,
  - **Then** the operation is rejected (same protection as the ledger in US-05).
- **Scenario 5: System Actions Have a System Actor**
  - **Given** an automatic action (retry job, callback, reconciliation),
  - **When** it moves money or changes a state,
  - **Then** the actor is recorded as `SYSTEM` together with the trigger (for example `retry-15min`).

---

### US-26: Nightly Settlement Reconciliation Report
**Identifier:** US-26  
**Mapped Requirement:** FR-26, Hard Case #7  
**Priority:** Should Have  
**Primary Actor:** Reconciliation Module / Support Employee  

**Story:**  
As a support employee,  
I want PayLink to compare each biller's nightly settlement file with its own payment records and report every difference,  
So that missing, duplicated or disputed payments are found and reviewed.

**Acceptance Criteria:**
- **Scenario 1: Matching Payments**
  - **Given** a settlement file where every listed payment matches a PayLink `Completed` payment with the same reference and amount,
  - **When** reconciliation runs,
  - **Then** the report shows all as matched with zero differences.
- **Scenario 2: Settlement Lists a Payment PayLink Has as Failed (Hard Case #7)**
  - **Given** PayLink has a payment as `Failed` or `Refunded`,
  - **When** the settlement file lists that payment as received,
  - **Then** the difference is flagged in the report for support review,
  - **And** the system does not change the payment or money automatically.
- **Scenario 3: Unknown Payment Resolved by the File**
  - **Given** a payment in `Unknown` and the file lists it,
  - **When** reconciliation runs,
  - **Then** the payment becomes `Completed` (fee and commission handled as in US-18),
  - **And** if the file does not list it, the payment becomes `Failed` and then the hold is released through `Refunded`.
- **Scenario 4: Other Differences**
  - **Given** a payment listed in the file but absent in PayLink, a payment `Completed` in PayLink but absent in the file, or an amount mismatch,
  - **When** reconciliation runs,
  - **Then** each case appears in the report with its own difference type.
- **Scenario 5: Re-Running the Same File**
  - **Given** a settlement file that was already processed,
  - **When** it is uploaded again,
  - **Then** no payment is changed twice and the report is regenerated or rejected as already processed.
- **Scenario 6: Malformed File**
  - **Given** a settlement file with an invalid format,
  - **When** reconciliation starts,
  - **Then** the file is rejected as a whole with an error and nothing is changed.

---

### US-27: Refund Request and Support Approval
**Identifier:** US-27  
**Mapped Requirement:** FR-27  
**Priority:** Could Have  
**Primary Actor:** Customer / Support Employee  

**Story:**  
As a customer,  
I want to request a refund of a completed payment that was wrong or disputed and have support approve or reject it,  
So that genuine mistakes can be corrected under human control.

**Acceptance Criteria:**
- **Scenario 1: Customer Requests Refund**
  - **Given** a customer's `Completed` payment,
  - **When** the customer submits a refund request with a reason,
  - **Then** a refund request is created with status `PENDING` and no money moves yet.
- **Scenario 2: Support Approves**
  - **Given** a `PENDING` refund request,
  - **When** support approves it,
  - **Then** the amount is credited back to the customer's wallet through compensating ledger entries,
  - **And** the action is audit logged and the customer is notified.
- **Scenario 3: Support Rejects**
  - **Given** a `PENDING` refund request,
  - **When** support rejects it with a reason,
  - **Then** no money moves and the customer is notified with the reason.
- **Scenario 4: Not Eligible**
  - **Given** a payment that is not `Completed` (for example `Failed`, `Unknown` or already refunded),
  - **When** a refund is requested,
  - **Then** the request is rejected, because those payments follow their own rules (US-13, US-14),
  - **And** a second request for the same payment is rejected while one is pending or approved.
- **Scenario 5: Agent Commission on Refund**
  - **Given** an approved refund of an agent-assisted payment,
  - **When** the refund is posted,
  - **Then** the commission is reversed according to the decision in Section 7, Ambiguity 8.

---

### US-28: Admin Daily Statistics
**Identifier:** US-28  
**Mapped Requirement:** FR-28  
**Priority:** Could Have  
**Primary Actor:** System Administrator  

**Story:**  
As an administrator,  
I want to see daily totals of payments, fees earned, commissions paid and failures per biller,  
So that I can monitor the business and spot a problem biller early.

**Acceptance Criteria:**
- **Scenario 1: Daily Totals**
  - **Given** a day with completed payments,
  - **When** the admin requests statistics for that date,
  - **Then** the response shows number and total amount of payments, total fees earned and total commissions paid.
- **Scenario 2: Failures per Biller**
  - **Given** failed, rejected and unknown payments on that day,
  - **When** statistics are requested,
  - **Then** the response shows counts per biller and per state.
- **Scenario 3: Figures Match the Ledger**
  - **Given** any day,
  - **When** fees and commissions are summed from the ledger,
  - **Then** they equal the totals in the report exactly.
- **Scenario 4: Day With No Activity**
  - **Given** a date with no payments,
  - **When** statistics are requested,
  - **Then** the report returns zeros, not an error.
- **Scenario 5: Only Admins**
  - **Given** a non-admin account,
  - **When** it requests statistics,
  - **Then** the request is rejected with HTTP 403.

---

---

## 6. Non-Functional Requirements (NFR Section)

To ensure PayLink fulfills carrier-grade production standards, the following six measurable non-functional requirements are defined and tested in Phase 1:

| NFR ID | Quality Attribute | Measurable Target | Measurement Method & Tooling | Verification Threshold (Pass Criteria) |
| :--- | :--- | :--- | :--- | :--- |
| **NFR-01** | **Correctness & Concurrency Integrity** | Zero double charges and zero negative balances under concurrent duplicate requests. | Multi-threaded concurrency test harness (100 parallel threads competing for single wallet balance). | 0 duplicate deductions; 0 balances below 0.00 EGP; 100% ledger balance reconciliation parity. |
| **NFR-02** | **Performance & Throughput** | 100 payments per second sustained for 1 minute against mock billers with p95 latency <= 500 ms. | Automated load generator (k6 / Locust / Gatling) targeting `/api/v1/payments`. | Sustained >= 100 req/sec for 60 seconds; p95 latency <= 500 ms; error rate < 0.1%. |
| **NFR-03** | **Resilience & Fault Isolation** | Total outage of one biller (e.g. AquaCo) causes 0 dropped or slowed payments to healthy billers (e.g. ElectroCo). | Chaos fault-injection test: mock AquaCo endpoint configured to 100% 500 errors / blackhole timeouts. | ElectroCo payment success rate maintains 100%; circuit breaker trips AquaCo after 3 failures; zero thread pool starvation. |
| **NFR-04** | **Modifiability & Extensibility** | Adding a new biller integration touches only the Biller Integration module and configuration files. | Git diff metric on new biller addition branch (`git diff --stat`). | 0 lines modified in Accounts, Wallet, or core PaymentProcessing packages; 100% changes isolated to BillerIntegration. |
| **NFR-05** | **Auditability & Traceability** | 100% of money movements and administrative updates generate immutable audit log records. | Automated audit pipeline verification test asserting audit log count matches ledger transactions. | 100% audit coverage (Audit Records / Money Movements = 1.0); all records include actor ID, UTC timestamp, action, and payload hash. |
| **NFR-06** | **Testability & CI Coverage** | At least 70% line and branch coverage across domain logic, strictly enforced in CI. | Code coverage tool (`pytest-cov` / `Jacoco` / `coverlet`) executed during GitHub Actions pipeline. | CI workflow fails if domain logic coverage is below 70.0%; coverage report artifact exported on every push. |

---

## 7. Ambiguities, AI Inquiries, and Architectural Decisions

During the requirements extraction and prompt-driven specification engineering, several critical domain ambiguities were uncovered, probed with AI models, and resolved with definitive architectural decisions:

```
+----------------------------------------------------------------------------------------------------+
|                                    AMBIGUITY RESOLUTION LIFECYCLE                                  |
|                                                                                                    |
|   1. Question/Ambiguity Discovered                                                                 |
|          |                                                                                         |
|          v                                                                                         |
|   2. AI Analysis & Alternative Trade-offs Evaluated                                                |
|          |                                                                                         |
|          v                                                                                         |
|   3. Engineering Critique (Detecting Risky/Flawed AI Suggestions)                                  |
|          |                                                                                         |
|          v                                                                                         |
|   4. Final Architectural Decision Enforced in Specification                                        |
+----------------------------------------------------------------------------------------------------+
```

### Ambiguity 1: Wallet Balance Architecture — Direct Column vs. Computed Ledger
- **The Ambiguity:** Should the customer wallet maintain a mutable `balance` column updated via `UPDATE wallets SET balance = balance - amount`, or should the balance be dynamically computed from ledger postings?
- **AI Initial Suggestion:** The AI originally suggested storing a single `current_balance` float column in the `wallets` table and updating it directly inside an ACID transaction to reduce query overhead.
- **Engineering Critique:** Direct mutable updates destroy auditability and make concurrent race condition detection nearly impossible. Floating-point values introduce binary representation rounding errors in currency (violating BR-11).
- **Final Decision:** Implement a dual-balance model (`available_balance`, `held_balance`) in exact decimal (`DECIMAL(18, 4)`). Every balance-altering event must emit an immutable double-entry record to `ledger_entries`. The cached balance on the wallet entity is strictly a materialized summary updated via atomic database row-locking alongside the ledger append.

### Ambiguity 2: Fee Handling upon Biller Refusal or Payment Failure
- **The Ambiguity:** If a customer initiates a payment with a 2.50 EGP service fee, and the upstream biller subsequently refuses the transaction (e.g., meter disconnected), does PayLink retain the service fee or refund the entire amount?
- **AI Initial Suggestion:** The AI suggested charging the 2.50 EGP service fee regardless of biller outcome because PayLink successfully processed the inquiry and executed the external gateway call.
- **Engineering Critique:** In consumer retail payment systems governed by consumer protection standards, charging fees for unrendered utility payments causes user disputes and chargebacks. Section 2.5 explicitly dictates that in `Failed` state, the entire hold is released to the wallet (`Refunded`).
- **Final Decision:** When a payment fails or is rejected, 100% of the reserved hold (both the bill principal and the service fee) is returned to the customer's available balance. PayLink only earns its service fee when the payment transitions to `Completed`.

### Ambiguity 3: Treatment of Network Timeouts and the `Unknown` State
- **The Ambiguity:** When an upstream biller takes longer than 10 seconds to respond, should the system immediately refund the customer to provide a positive user experience?
- **AI Initial Suggestion:** The AI recommended timing out after 10 seconds, releasing the hold back to the customer's available balance immediately, and logging a background warning.
- **Engineering Critique:** This suggestion is dangerous. If PayLink releases the hold and the slow biller actually debited the account 5 seconds later, PayLink suffers an irrecoverable financial loss.
- **Final Decision:** Section 2.5 and 2.6 are strictly enforced. A payment exceeding 10 seconds transitions to `Unknown`. **Money remains held in `held_balance`**. No refund is ever permitted until explicit confirmation is obtained via:
  1. The 3-tier retry query schedule (at 1 minute, 5 minutes, 15 minutes),
  2. Asynchronous callback, or
  3. The nightly settlement reconciliation file.

### Ambiguity 4: Idempotency Key Scope and Lifecycle Storage
- **The Ambiguity:** How should idempotency keys be scoped, how long should they persist, and what should happen if a client reuses an idempotency key with a modified payload?
- **AI Initial Suggestion:** Store idempotency keys in an in-memory cache expiring after 60 seconds, keyed only by the UUID string.
- **Engineering Critique:** If the server restarts or a request takes more than 60 seconds to retry, a duplicate charge could occur. Furthermore, key collision or malicious payload alteration was unaddressed.
- **Final Decision:** Idempotency keys are scoped per authenticated customer (`customer_id + idempotency_key`) and persisted in the relational database with a SHA-256 hash of the request body and a TTL of 24 hours. Attempting to reuse an active key with a mismatched request payload immediately triggers HTTP 409 Conflict.

### Ambiguity 5: Agent Commission Allocation Timing
- **The Ambiguity:** For transactions conducted through an agent terminal, when is the 40% commission credited to the agent's wallet?
- **AI Initial Suggestion:** Credit the commission immediately upon payment submission (`Initiated`).
- **Engineering Critique:** If the payment subsequently fails at the biller or is rejected due to invalid account credentials, PayLink would have to initiate clawback ledger operations against the agent.
- **Final Decision:** Agent commission is strictly credited in the same atomic transaction that marks the payment `Completed`. If the payment fails or enters `Unknown`, no commission ledger entry is created.

### Ambiguity 6: What counts toward the daily limit, and is the fee included?
- **The Ambiguity:** Section 2.2 says a basic account may pay at most 5,000 EGP per day. It does not say whether payments still in progress count, or whether the limit applies to the bill amount or to bill + fee.
- **Options:** (a) completed payments only; (b) completed plus in-flight payments (`FundsHeld`, `SentToBiller`, `Unknown`).
- **Confirmed Phase 2 Decision:** Count completed and in-flight payments (`FundsHeld`, `SentToBiller`, `Unknown`) evaluated on the UTC calendar day, so several quick payments cannot bypass the limit while earlier ones are still waiting for a biller. Rejected, failed, and refunded payments do not count. The limit is checked on the bill amount (excluding service fees).
- **Impact:** US-19. BR-01 wording aligned accordingly.

### Ambiguity 7: Which wallet is debited in an agent payment?
- **The Ambiguity:** FR-17 says an agent can pay on behalf of a customer, but not whose money is used.
- **Options:** (a) the customer's wallet, funded earlier by an agent cash top-up (US-04); (b) the agent's own wallet, with the agent collecting cash from the customer.
- **Proposed Decision (to be confirmed by the team before Phase 2):** (a). The customer's wallet is debited and the customer's limits apply. The agent only earns commission (US-18).

### Ambiguity 8: Refund of a completed payment versus the state machine
- **The Ambiguity:** Section 2.5 says `Completed` is final and `Refunded` is reached only from `Failed`. FR-27 requires a refund of a completed payment.
- **Options:** (a) add a `Completed -> Refunded` transition; (b) keep the payment `Completed` and record the refund as a separate refund request with compensating ledger entries.
- **Proposed Decision (to be confirmed by the team before Phase 2):** (b). The payment state diagram stays exactly as in the brief. The fee is returned with the amount, and the agent commission is reversed with a ledger entry. FR-27 is only "Could", so it is built last.
- **Open question:** whether the biller is asked to return the money is outside the brief and assumed not part of the project.

### Ambiguity 9: How long to wait for a TopUpNet callback
- **The Ambiguity:** TopUpNet answers `accepted` and calls back "minutes later". The brief does not say what happens if no callback arrives.
- **Proposed Decision (to be confirmed by the team before Phase 2):** After `accepted`, the payment stays `SentToBiller`. If no callback arrives within a configurable waiting period, the payment moves to `Unknown` and the normal retry and reconciliation rules apply (no automatic refund). The length of the waiting period is a configuration value to be decided by the team.

### Ambiguity 10: What counts as a "payment" for the velocity rule
- **The Ambiguity:** The rule says more than 5 payments in 60 seconds. It does not say whether rejected attempts and idempotent replays are counted.
- **Confirmed Phase 2 Decision:** Canonical fraud check chain order is `BlockedAccount -> VelocityLimit -> SinglePaymentBounds -> DailyLimit` (matching US-20 Scenario 6). Every new non-replayed payment request reaching the velocity check counts toward the 60-second window (even if later rejected by bounds/daily limits), while idempotent replays (US-10) do not count.

### Ambiguity 11: Fee changes and rounding
- **The Ambiguity:** (a) What happens to a customer who saw a fee at inquiry if the admin changes the fee before they pay. (b) How percentage fees are rounded.
- **Confirmed Phase 2 Decision:** (a) The fee shown at inquiry is stored with the inquiry reference and used for that payment, so the customer pays exactly what was shown. (b) Both percentage fees and the 40% agent commission are rounded to 2 decimal places using `ROUND_HALF_UP` (applied before enforcing the 1.00 EGP mobile top-up minimum). Promotions use inclusive UTC windows (`startDate <= now <= endDate`) with at most one active biller promotion at a time. All calculations use exact decimal arithmetic (BR-11).

### Ambiguity 12: Notification retry timing
- **The Ambiguity:** The brief says retry 3 times, then mark undelivered, but gives no interval.
- **Proposed Decision (to be confirmed by the team before Phase 2):** The interval between retries is a configuration value (the team picks a default). A retry never changes the payment state.

---

## 8. Traceability Matrix

| Brief Requirement ID | Requirement Summary | User Story ID | Test / NFR Verification Link | Priority |
| :--- | :--- | :--- | :--- | :--- |
| **FR-1** | Customer registration & basic verification | [US-01](#us-01-customer-registration--tier-1-basic-profile-setup) | NFR-05, Integration Test `test_register_basic_customer` | Must |
| **FR-2** | Upgrade to verified with elevated limits | [US-02](#us-02-account-verification-upgrade--kyc-limits-increase) | NFR-05, Integration Test `test_upgrade_kyc_limits` | Should |
| **FR-3** | View wallet balances and history | [US-03](#us-03-real-time-wallet-balance--transaction-history-view) | NFR-01, Integration Test `test_balance_and_ledger_statement` | Must |
| **FR-4** | Top up wallet via simulated card/cash | [US-04](#us-04-digital-wallet-top-up-via-card-simulation--agent-cash) | NFR-01, Unit Test `test_wallet_topup_success` | Must |
| **FR-5** | Double-entry ledger balances | [US-05](#us-05-double-entry-immutable-ledger-recording) | NFR-01, NFR-05, Unit Test `test_ledger_immutability` | Must |
| **FR-6** | Admin biller and service management | [US-06](#us-06-administrative-biller-and-service-catalog-management) | NFR-04, API Test `test_admin_create_biller_service` | Must |
| **FR-7** | Customer biller catalog discovery | [US-07](#us-07-public-biller-catalog-discovery--input-validation-schemas) | NFR-04, API Test `test_biller_catalog_schema_discovery` | Must |
| **FR-8** | Bill inquiry and fee calculation preview | [US-08](#us-08-real-time-biller-debt-inquiry--fee-breakdown-preview) | NFR-02, Unit Test `test_bill_inquiry_fee_calculation` | Must |
| **FR-9** | Bill payment from wallet | [US-09](#us-09-wallet-funded-bill-payment-initiation) | NFR-01, NFR-02, Integration Test `test_pay_bill_success` | Must |
| **FR-10** | Idempotency handling (Hard Case #1) | [US-10](#us-10-strict-idempotency-handling-for-payment-requests) | Hard Case #1 Test `test_idempotent_duplicate_request` | Must |
| **FR-11** | Payment state machine transitions | [US-11](#us-11-payment-state-machine--deterministic-transitions) | NFR-06, Unit Test `test_payment_state_machine_transitions` | Must |
| **FR-12** | Pre-auth hold & failure release (Hard Case #3, #4) | [US-12](#us-12-pre-authorization-funds-reservation-available-to-held-balance), [US-13](#us-13-biller-rejection-handling--immediate-hold-release) | Hard Case #3, #4 Concurrency Tests | Must |
| **FR-13** | Timeout to Unknown & retries (Hard Case #2) | [US-14](#us-14-biller-timeout-handling-unknown-state--hold-retention) | Hard Case #2 Timeout Test `test_biller_timeout_unknown` | Must |
| **FR-14** | Async callbacks from TopUpNet, duplicates ignored | [US-16](#us-16-topupnet-asynchronous-callback-handling) | Hard Case #6 Test `test_duplicate_callback_ignored` | Must |
| **FR-15** | At least 3 billers with different formats | [US-15](#us-15-multi-protocol-biller-adapter-integration) | NFR-03, NFR-04, Hard Case #3 and #8 Tests `test_aquaco_refusal_releases_hold`, `test_add_new_biller_touches_only_integration` | Must |
| **FR-16** | Fees per section 2.6 including promotion | [US-17](#us-17-service-fee-calculation-and-promotion-window) | Unit Test `test_fee_strategies_and_promotion` | Must |
| **FR-17** | Agent pays for customer and earns commission | [US-18](#us-18-agent-assisted-payment-and-commission) | Unit Test `test_agent_commission_40_percent_on_completion` | Should |
| **FR-18** | Single and daily limits with clear reason | [US-19](#us-19-payment-amount-and-daily-limit-enforcement) | Unit Test `test_payment_and_daily_limits` | Must |
| **FR-19** | Velocity rule blocks account 10 minutes | [US-20](#us-20-velocity-fraud-check-and-temporary-block) | Unit Test `test_velocity_block` | Should |
| **FR-20** | Support searches payment and sees history | [US-21](#us-21-support-payment-search-and-full-history) | API Test `test_support_payment_history` | Must |
| **FR-21** | Support blocks and unblocks account | [US-22](#us-22-support-account-block-and-unblock) | API Test `test_support_block_unblock` | Should |
| **FR-22** | SMS and push on completion and failure | [US-23](#us-23-payment-notifications-with-retry-and-undelivered-status) | Hard Case #5 Test `test_sms_down_payment_still_completes` | Must |
| **FR-23** | Failed notifications retried 3 times then undelivered | [US-23](#us-23-payment-notifications-with-retry-and-undelivered-status) | Hard Case #5 Test `test_notification_marked_undelivered_after_3_retries` | Should |
| **FR-24** | Fees and limits editable without redeploy | [US-24](#us-24-runtime-configuration-of-fees-and-limits) | Integration Test `test_runtime_fee_change` | Should |
| **FR-25** | Audit log for every money movement and admin action | [US-25](#us-25-audit-logging-of-money-movements-and-admin-actions) | NFR-05, Integration Test `test_audit_coverage_equals_ledger` | Must |
| **FR-26** | Daily reconciliation report from settlement file | [US-26](#us-26-nightly-settlement-reconciliation-report) | Hard Case #7 Test `test_settlement_flags_failed_payment` | Should |
| **FR-27** | Refund of completed payment approved by support | [US-27](#us-27-refund-request-and-support-approval) | API Test `test_refund_request_approval` | Could |
| **FR-28** | Admin daily totals and failures per biller | [US-28](#us-28-admin-daily-statistics) | API Test `test_admin_daily_statistics` | Could |

> FR-22 and FR-23 are covered by a single story, US-23.
