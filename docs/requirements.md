# PayLink System Requirements Specification (SRS)
**Project:** PayLink Utility Bill-Payment and Digital Wallet Backend  
**Document Version:** 1.0.0 (Phase 1 Deliverable)  
**Lead Contributor:** Student 1 (Requirements Lead — Part A: Core Business Requirements & Foundation)  
**Target Delivery Date:** Wednesday 25 November 2026  

---

## Table of Contents
1. [Project Problem Summary](#1-project-problem-summary)
2. [Scope and System Boundaries](#2-scope-and-system-boundaries)
3. [Stakeholder Analysis](#3-stakeholder-analysis)
4. [Domain Model & Core Business Rules](#4-domain-model--core-business-rules)
5. [User Stories & Acceptance Criteria (US-01 to US-14)](#5-user-stories--acceptance-criteria-us-01-to-us-14)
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
6. [Non-Functional Requirements (NFR Section)](#6-non-functional-requirements-nfr-section)
7. [Ambiguities, AI Inquiries, and Architectural Decisions](#7-ambiguities-ai-inquiries-and-architectural-decisions)
8. [Traceability Matrix (Part A)](#8-traceability-matrix-part-a)
9. [Requirements Pack — Part B (US-15 to US-28)](#9-requirements-pack--part-b-us-15-to-us-28)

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

## 5. User Stories & Acceptance Criteria (US-01 to US-14)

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

---

## 8. Traceability Matrix (Part A)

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


---

## 9. Requirements Pack — Part B (US-15 to US-28)
> [!NOTE]
> **Owner:** Student 2 (Requirements — Part B)  
> **Scope:** Remaining functional requirements US-15 to US-28 covering:
> - Biller Integrations (FR-15)
> - Asynchronous Webhook Callbacks (FR-14)
> - Fee Calculations & Promotion Window Config (FR-16)
> - Agent Assisted Payments & Commission Accrual (FR-17)
> - Payment Limits & Single-Payment Bounds Enforcement (FR-18)
> - Velocity Fraud Detection & Automated Account Freeze (FR-19)
> - Support Staff Payment Reference Search & History Audit (FR-20)
> - Support Staff Account Block/Unblock Operations (FR-21)
> - Multi-Channel Notifications (SMS, Push) on State Change (FR-22)
> - Failed Notification Retry Policy & Undelivered Status (FR-23)
> - Dynamic Runtime Configuration of Fees & Limits (FR-24)
> - Comprehensive Audit Logging of Financial & Administrative Actions (FR-25)
> - Settlement File Nightly Ingestion & Reconciliation Variance Reporting (FR-26)
> - Post-Completion Refund Dispute Request & Support Approval Workflow (FR-27)
> - Administrative Aggregate Reporting & Biller Failure Analytics (FR-28)
