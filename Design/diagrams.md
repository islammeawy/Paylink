# PayLink Architecture & Design Pack (Phase 1)
**Project:** PayLink Utility Bill-Payment and Digital Wallet Backend  
**Document Version:** 1.1.0 (Phase 1 Deliverable — Part B Design Pack)  
**Author:** Student 2 (Requirements Part B + Core System Diagrams)  
**Deliverables Included:** Use Case Diagram, Domain Class Diagram, Entity-Relationship (ER) Diagram  
**Diagram Tooling:** Mermaid (Direct GitHub Markdown Rendering + Standalone `.mmd` Source Files)  
**Standalone Source Links:**  
- [use-case.mmd](file:///c:/Users/yujiro.k/Downloads/adv%20software%20ass/docs/design/use-case.mmd)
- [class-diagram.mmd](file:///c:/Users/yujiro.k/Downloads/adv%20software%20ass/docs/design/class-diagram.mmd)
- [er-diagram.mmd](file:///c:/Users/yujiro.k/Downloads/adv%20software%20ass/docs/design/er-diagram.mmd)

---

## Table of Contents
1. [Overview & Architectural Context](#1-overview--architectural-context)
2. [Diagram 1: System Use Case Diagram](#2-diagram-1-system-use-case-diagram)
   - [2.1 Mermaid Source](#21-mermaid-source)
   - [2.2 Actor & Boundary Specifications](#22-actor--boundary-specifications)
   - [2.3 Key <<include>> and <<extend>> Relationships](#23-key-include-and-extend-relationships)
3. [Diagram 2: Domain Class Diagram](#3-diagram-2-domain-class-diagram)
   - [3.1 Mermaid Source](#31-mermaid-source)
   - [3.2 Domain Model Highlights](#32-domain-model-highlights)
   - [3.3 Pattern Alignment (Adapter, Factory, State, Strategy)](#33-pattern-alignment-adapter-factory-state-strategy)
4. [Diagram 3: Database Entity-Relationship (ER) Diagram](#4-diagram-3-database-entity-relationship-er-diagram)
   - [4.1 Mermaid Source](#41-mermaid-source)
   - [4.2 Relational Schema Specifications (17 Tables)](#42-relational-schema-specifications-17-tables)
   - [4.3 Financial Integrity & Concurrency Constraints](#43-financial-integrity--concurrency-constraints)
5. [Traceability Matrix (User Stories to Design Elements)](#5-traceability-matrix-user-stories-to-design-elements)
6. [Prompt Engineering Log Entries for Student 2](#6-prompt-engineering-log-entries-for-student-2)

---

## 1. Overview & Architectural Context

PayLink is an enterprise-grade digital payment aggregation and dual-balance digital wallet backend engineered for the Egyptian utility sector. The system handles heterogeneous utility providers (ElectroCo, AquaCo, TopUpNet, NetCo) through decoupled adapters while enforcing strict financial invariants:
1. **Mathematical Ledger Derivative:** Wallets do not maintain mutable standalone balances; balances are materialized projections derived from an append-only double-entry ledger journal.
2. **Deterministic Two-Phase Execution:** Every payment mandates pre-authorization balance reservation (`available_balance -> held_balance`) prior to biller network dispatch, eliminating overdraw risks.
3. **Resilient Failure & Idempotency Controls:** Strict request deduplication per customer and deterministic payment lifecycle handling prevent double charges and premature refunds during network timeouts.

This design pack delivers the three core structural and functional diagrams required by Phase 1, rendered natively in Mermaid and synchronized with standalone `.mmd` source files in `/docs/design/`.

---

## 2. Diagram 1: System Use Case Diagram

The Use Case Diagram defines the interactions between human and system actors and the internal functional subsystems of PayLink, covering all 28 User Stories.

### 2.1 Mermaid Source

```mermaid
flowchart LR
    %% Actors Layer
    subgraph Actors ["System Actors"]
        Customer["👤 Retail Customer"]
        Agent["🏪 Retail Agent"]
        Admin["⚙️ System Administrator"]
        Support["🎧 Support Staff"]
        Auditor["🔍 Compliance Auditor"]
        Biller["🏢 Upstream Biller<br/>(ElectroCo / AquaCo / TopUpNet)"]
        SmsPush["📨 SMS / Push Provider"]
        Scheduler["⏱️ Background Engine<br/>(Scheduler / Workers)"]
    end

    %% Actor Specialization
    Agent -.->|Specializes| Customer

    %% System Boundary
    subgraph PayLink ["PayLink Platform Boundary"]

        %% Subsystem 1: Accounts & Wallets
        subgraph Sub_Account ["1. Accounts and Wallets"]
            UC1(["Register Account (US-01)"])
            UC2(["Upgrade to Verified Tier (US-02)"])
            UC3(["View Balance and History (US-03)"])
            UC4(["Top-Up Wallet via Card (US-04)"])
            UC26(["Cash Top-Up for Customer (US-04)"])
        end

        %% Subsystem 2: Catalog & Inquiry
        subgraph Sub_Catalog ["2. Catalog and Inquiry"]
            UC5(["Browse Biller Catalog (US-07)"])
            UC6(["Inquire Bill Debt and Fees (US-08)"])
        end

        %% Subsystem 3: Payment Processing
        subgraph Sub_Payment ["3. Core Payment Processing"]
            UC7(["Pay Utility Bill (US-09)"])
            UC8(["Agent Assisted Payment (US-18)"])
            UC9(["Enforce Idempotency (US-10)"])
            UC10(["Validate Fraud and Limits (US-19, US-20)"])
            UC11(["Pre-Authorize Hold Funds (US-12)"])
            UC12(["Dispatch Biller Adapter (US-15)"])
            UC13(["Release Hold on Failure (US-13)"])
            UC14(["Process Async Callback (US-16)"])
            UC23(["Retry Unknown Payment 1m/5m/15m (US-14)"])
            UC24(["Send SMS and Push Notifications (US-23)"])
        end

        %% Subsystem 4: Support Operations
        subgraph Sub_Support ["4. Support Operations"]
            UC15(["Search Payment History (US-21)"])
            UC16(["Block or Unblock Account (US-22)"])
            UC17(["Request Refund (US-27)"])
            UC18(["Approve or Reject Refund (US-27)"])
        end

        %% Subsystem 5: Administration, Audit & Reconciliation
        subgraph Sub_Admin ["5. Administration, Audit and Reconciliation"]
            UC19(["Manage Billers and Services (US-06)"])
            UC20(["Configure Runtime Fees and Limits (US-24)"])
            UC21(["Run Nightly Reconciliation (US-26)"])
            UC22(["View Daily Statistics (US-28)"])
            UC25(["Record and View Audit Log (US-25)"])
        end

    end

    %% Customer Associations
    Customer --> UC1
    Customer --> UC2
    Customer --> UC3
    Customer --> UC4
    Customer --> UC5
    Customer --> UC6
    Customer --> UC7
    Customer --> UC17

    %% Agent Associations
    Agent --> UC8
    Agent --> UC26

    %% Support Staff Associations
    Support --> UC15
    Support --> UC16
    Support --> UC18

    %% Administrator Associations
    Admin --> UC19
    Admin --> UC20
    Admin --> UC22
    Admin --> UC25

    %% Auditor Associations
    Auditor --> UC25

    %% Biller & External Provider Associations
    Biller --> UC14
    Biller --> UC21
    SmsPush <-- UC24

    %% Background Engine Associations
    Scheduler --> UC21
    Scheduler --> UC23

    %% Include Relationships (Mandatory Pipeline Steps)
    UC7 -.->|"«include»"| UC9
    UC7 -.->|"«include»"| UC10
    UC7 -.->|"«include»"| UC11
    UC7 -.->|"«include»"| UC12
    UC7 -.->|"«include»"| UC24
    UC8 -.->|"«include»"| UC7

    %% Extend Relationship (Conditional on Failure)
    UC13 -.->|"«extend»<br/>on biller failure"| UC7
```

### 2.2 Actor & Boundary Specifications
- **Retail Customer:** Initiates personal account registration, KYC tier updates, balance/statement inquiries, card deposits, bill debt queries, payments, and disputes.
- **Retail Agent:** Commercial actor specializing Customer capabilities. Conducts in-person cash top-ups (`UC26`) and executes payments on behalf of walk-in cash clients (`UC8`), earning a 40% fee commission upon completion.
- **Support Staff:** Back-office persona with permissions to search transactions across state transitions, manually toggle account blocks with documented rationale, and approve/reject refund claims.
- **System Administrator:** Configures runtime parameters (fees, promotional dates, daily ceilings), manages the biller/service catalog, and monitors daily aggregation analytics.
- **Compliance Auditor:** Independent regulatory actor inspecting the immutable audit log journal and ledger consistency reports.
- **Upstream Biller (ElectroCo / AquaCo / TopUpNet):** External enterprise systems fulfilling debt queries, processing payments, transmitting asynchronous status webhooks, and providing settlement reconciliation files.
- **SMS / Push Provider:** External telecommunication gateway receiving asynchronous customer receipts and transaction alerts.
- **Background Engine (Scheduler / Workers):** Automated daemon driving timed retry queries for `Unknown` payments (at 1m, 5m, and 15m intervals) and executing nightly reconciliation batch runs.

### 2.3 Key `<<include>>` and `<<extend>>` Relationships
- **`Pay Utility Bill` <<include>> `Enforce Idempotency`:** Guarantees atomic distributed locking and deduplication on `Idempotency-Key` before initiating financial state changes.
- **`Pay Utility Bill` <<include>> `Validate Fraud and Limits`:** Sequentially evaluates velocity blocks (max 5 tx/60s), single bounds (5 to 10,000 EGP), and daily tier ceilings (5,000 EGP Basic / 30,000 EGP Verified).
- **`Pay Utility Bill` <<include>> `Pre-Authorize Hold Funds`:** Atomically transfers `bill_amount + fee_amount` from `available_balance` to `held_balance`.
- **`Pay Utility Bill` <<include>> `Dispatch Biller Adapter`:** Dynamically resolves the protocol adapter via factory and invokes upstream biller endpoints.
- **`Pay Utility Bill` <<include>> `Send SMS and Push Notifications`:** Asynchronously dispatches transaction receipts to customer channels with 3-phase retry on provider failure.
- **`Release Hold on Failure` <<extend>> `Pay Utility Bill`:** Executes **only** when the upstream biller returns a hard refusal/error code, immediately compensating the held balance to available funds.

---

## 3. Diagram 2: Domain Class Diagram

The Domain Class Diagram captures the object-oriented structure of PayLink, showcasing core business entities, encapsulation of invariants, pattern implementations, and domain relationships.

### 3.1 Mermaid Source

```mermaid
classDiagram
    %% Core Domain Entities
    class User {
        +UUID id
        +String phoneNumber
        +String fullName
        +String nationalId
        +UserTier tier
        +UserStatus status
        +UserRole role
        +DateTime blockedUntil
        +DateTime createdAt
        +upgradeToVerified(nationalId: String)
        +block(reason: String)
        +unblock()
        +isBlocked() Boolean
    }

    class Wallet {
        +UUID id
        +UUID userId
        +Decimal availableBalance
        +Decimal heldBalance
        +String currency
        +holdFunds(amount: Decimal) Boolean
        +releaseHold(amount: Decimal)
        +chargeHeldFunds(amount: Decimal)
        +credit(amount: Decimal)
    }

    %% Double-Entry Ledger Subsystem
    class LedgerTransaction {
        +UUID id
        +UUID paymentId
        +String transactionType
        +DateTime createdAt
    }

    class LedgerEntry {
        +UUID id
        +UUID transactionId
        +UUID walletId
        +String accountType
        +EntryDirection direction
        +Decimal amount
        +String entryType
        +DateTime createdAt
    }

    %% Payment Core & State Transitions
    class Payment {
        +UUID id
        +String idempotencyKey
        +UUID customerId
        +UUID agentId
        +UUID serviceId
        +UUID inquiryId
        +Decimal billAmount
        +Decimal feeAmount
        +Decimal totalAmount
        +PaymentState state
        +String billerReference
        +DateTime createdAt
        +transitionTo(newState: PaymentState, cause: String, actor: String)
    }

    class StateTransition {
        +UUID id
        +UUID paymentId
        +PaymentState fromState
        +PaymentState toState
        +String cause
        +String actor
        +DateTime createdAt
    }

    class PaymentStateMachine {
        +canTransition(fromState: PaymentState, toState: PaymentState) Boolean
        +validateTransition(fromState: PaymentState, toState: PaymentState)
    }

    class BillInquiry {
        +UUID id
        +UUID customerId
        +UUID serviceId
        +String billReference
        +Decimal billAmount
        +Decimal feeAmount
        +Decimal totalAmount
        +DateTime expiresAt
        +DateTime createdAt
        +isExpired() Boolean
    }

    class IdempotencyRecord {
        +String idempotencyKey
        +UUID customerId
        +String requestPayloadHash
        +String responseBody
        +DateTime expiresAt
        +isValid(hash: String) Boolean
    }

    %% Biller Subsystem & Adapter / Factory Patterns
    class Biller {
        +UUID id
        +String code
        +String name
        +BillerProtocol protocol
        +Boolean isActive
    }

    class BillerService {
        +UUID id
        +UUID billerId
        +String serviceName
        +String validationPattern
        +Boolean isActive
        +validateInput(reference: String) Boolean
    }

    class BillerAdapterFactory {
        +getAdapter(biller: Biller) BillerAdapter
    }

    class BillerAdapter {
        <<interface>>
        +inquire(billReference: String) InquiryResult
        +pay(paymentRequest: PaymentRequest) PaymentResult
        +queryStatus(paymentReference: String) PaymentResult
    }

    class ElectroCoAdapter {
        +inquire()
        +pay()
        +queryStatus()
    }
    class AquaCoAdapter {
        +inquire()
        +pay()
        +queryStatus()
    }
    class TopUpNetAdapter {
        +inquire()
        +pay()
        +queryStatus()
        +handleCallback(payload: JSON)
    }

    BillerAdapter <|.. ElectroCoAdapter
    BillerAdapter <|.. AquaCoAdapter
    BillerAdapter <|.. TopUpNetAdapter
    BillerAdapterFactory ..> BillerAdapter : creates

    %% Operations, Configuration, Audit & Disputes
    class SystemConfig {
        +String configKey
        +String configValue
        +String description
        +UUID updatedBy
        +DateTime updatedAt
        +getInt() Int
        +getDecimal() Decimal
    }

    class FeeConfiguration {
        +UUID id
        +UUID billerServiceId
        +String feeType
        +Decimal fixedAmount
        +Decimal percentageRate
        +Decimal minAmount
        +Decimal tierThreshold
        +Decimal feeAboveThreshold
        +DateTime promoStartDate
        +DateTime promoEndDate
        +calculateFee(amount: Decimal) Decimal
    }

    class AuditLog {
        +UUID id
        +String actorId
        +String actorRole
        +String action
        +String targetEntity
        +String referenceId
        +String oldValue
        +String newValue
        +String reason
        +String payloadHash
        +DateTime timestamp
    }

    class RefundRequest {
        +UUID id
        +UUID paymentId
        +UUID requestedBy
        +Decimal refundAmount
        +RefundStatus status
        +String reason
        +UUID reviewedBy
        +approve(adminId: UUID)
        +reject(adminId: UUID, reason: String)
    }

    class SettlementFile {
        +UUID id
        +UUID billerId
        +Date settlementDate
        +Int totalRecords
        +SettlementStatus status
        +reconcile()
    }

    class SettlementRecord {
        +UUID id
        +UUID settlementFileId
        +String billerReference
        +Decimal amount
        +String reportedStatus
        +String matchStatus
    }

    class NotificationLog {
        +UUID id
        +UUID paymentId
        +String channel
        +String destination
        +NotificationStatus status
        +Int retryCount
        +DateTime sentAt
    }

    %% Enumerations
    class PaymentState {
        <<enumeration>>
        Initiated
        FundsHeld
        SentToBiller
        Completed
        Failed
        Unknown
        Refunded
        Rejected
    }

    class UserTier {
        <<enumeration>>
        BASIC
        VERIFIED
    }

    class UserStatus {
        <<enumeration>>
        ACTIVE
        BLOCKED
    }

    class UserRole {
        <<enumeration>>
        CUSTOMER
        AGENT
        SUPPORT
        ADMIN
    }

    class NotificationStatus {
        <<enumeration>>
        SENT
        RETRYING
        UNDELIVERED
    }

    %% Domain Associations & Cardinality
    User "1" *-- "1" Wallet : owns
    User "1" -- "0..*" Payment : initiates
    Wallet "1" -- "0..*" LedgerEntry : tracks
    Payment "1" -- "0..*" LedgerTransaction : generates
    LedgerTransaction "1" *-- "2..*" LedgerEntry : consists_of
    Payment "1" *-- "0..*" StateTransition : records
    Payment "1" -- "1" PaymentState : has
    Payment ..> PaymentStateMachine : validates_via
    User "1" -- "1" UserTier : classified_by
    User "1" -- "1" UserStatus : governed_by
    User "1" -- "1" UserRole : authorized_as
    Biller "1" *-- "1..*" BillerService : offers
    BillerService "1" -- "1" FeeConfiguration : configured_with
    Payment --> BillerService : targets
    Payment --> BillInquiry : binds_quoted_fee
    Biller --> BillerAdapter : uses
    Payment "1" -- "0..1" RefundRequest : subject_to
    Payment "1" -- "0..*" NotificationLog : triggers
    Biller "1" -- "0..*" SettlementFile : submits
    SettlementFile "1" *-- "1..*" SettlementRecord : contains
```

### 3.2 Domain Model Highlights
- **Strict Double-Entry Invariant:** Fund transfers do not mutate bare wallet columns. Instead, each event instantiates a `LedgerTransaction` composed of at least two balancing `LedgerEntry` postings (one Debit and one Credit) with zero algebraic residual.
- **Audit-Backed State Transitions:** The `Payment` entity maintains an immutable collection of `StateTransition` records capturing `fromState`, `toState`, `cause`, `actor`, and timestamps, fully satisfying support investigation requirements (US-21).
- **Inquiry-Fee Binding:** Payments maintain a direct reference to a `BillInquiry` record (`inquiryId`), guaranteeing that the fee quoted to the customer remains immutable during execution even if administrative rules change concurrently (resolving Ambiguity 11).

### 3.3 Pattern Alignment (Adapter, Factory, State, Strategy)
- **Adapter Pattern:** `BillerAdapter` abstracts the heterogeneous transport mechanisms (REST/JSON for ElectroCo, SOAP/XML for AquaCo, and Webhooks for TopUpNet).
- **Factory Pattern:** `BillerAdapterFactory` encapsulates adapter instantiation based on biller configuration, enabling zero-code extension for new billers (Hard Case #8).
- **State Pattern:** `PaymentStateMachine` governs permissible lifecycles, ensuring terminal states (`Completed`, `Rejected`, `Refunded`) cannot be altered and permitting transition paths including `Unknown -> Failed` and `Unknown -> Completed`.
- **Strategy Pattern:** `FeeConfiguration` computes fixed fees, percentage rates with minimum bounds, tiered internet brackets, and promotional date-window overrides.

---

## 4. Diagram 3: Database Entity-Relationship (ER) Diagram

The ER Diagram defines the relational database architecture supporting ACID consistency, relational integrity, and high-concurrency wallet operations.

### 4.1 Mermaid Source

```mermaid
erDiagram
    USERS ||--|| WALLETS : "owns"
    USERS ||--o{ PAYMENTS : "initiates"
    USERS ||--o{ IDEMPOTENCY_KEYS : "owns"
    USERS ||--o{ BILL_INQUIRIES : "inquires"
    USERS ||--o{ SYSTEM_CONFIGS : "updates"
    
    WALLETS ||--o{ LEDGER_ENTRIES : "contains"
    
    PAYMENTS ||--o{ LEDGER_TRANSACTIONS : "generates"
    LEDGER_TRANSACTIONS ||--|{ LEDGER_ENTRIES : "balances"
    
    PAYMENTS ||--o{ PAYMENT_STATE_HISTORY : "tracks"
    PAYMENTS ||--o| REFUND_REQUESTS : "can have"
    PAYMENTS ||--o{ NOTIFICATION_LOGS : "triggers"
    BILL_INQUIRIES ||--o| PAYMENTS : "locks_fee_for"
    
    BILLERS ||--|{ BILLER_SERVICES : "provides"
    BILLER_SERVICES ||--o{ PAYMENTS : "targeted_by"
    BILLER_SERVICES ||--o{ FEE_CONFIGURATIONS : "configured_with"
    BILLER_SERVICES ||--o{ BILL_INQUIRIES : "subject_of"
    
    BILLERS ||--o{ SETTLEMENT_FILES : "submits"
    SETTLEMENT_FILES ||--o{ SETTLEMENT_RECORDS : "contains"

    USERS {
        uuid id PK
        string phone_number UK
        string full_name
        string national_id
        string tier
        string status
        string role
        timestamp blocked_until
        timestamp created_at
    }

    WALLETS {
        uuid id PK
        uuid user_id FK
        decimal available_balance
        decimal held_balance
        string currency
        timestamp updated_at
    }

    LEDGER_TRANSACTIONS {
        uuid id PK
        uuid payment_id FK
        string transaction_type
        timestamp created_at
    }

    LEDGER_ENTRIES {
        uuid id PK
        uuid transaction_id FK
        uuid wallet_id FK
        string account_type
        string direction
        decimal amount
        string entry_type
        timestamp created_at
    }

    PAYMENTS {
        uuid id PK
        string idempotency_key
        uuid customer_id FK
        uuid agent_id FK
        uuid service_id FK
        uuid inquiry_id FK
        decimal bill_amount
        decimal fee_amount
        decimal total_amount
        string state
        string biller_reference
        timestamp created_at
        timestamp updated_at
    }

    PAYMENT_STATE_HISTORY {
        uuid id PK
        uuid payment_id FK
        string from_state
        string to_state
        string cause
        string actor
        timestamp created_at
    }

    BILL_INQUIRIES {
        uuid id PK
        uuid customer_id FK
        uuid service_id FK
        string bill_reference
        decimal bill_amount
        decimal fee_amount
        decimal total_amount
        timestamp expires_at
        timestamp created_at
    }

    IDEMPOTENCY_KEYS {
        string idem_key PK
        uuid customer_id PK,FK
        string request_hash
        text response_payload
        timestamp expires_at
    }

    BILLERS {
        uuid id PK
        string code UK
        string name
        string protocol
        boolean is_active
    }

    BILLER_SERVICES {
        uuid id PK
        uuid biller_id FK
        string service_name
        string validation_pattern
        boolean is_active
    }

    FEE_CONFIGURATIONS {
        uuid id PK
        uuid biller_service_id FK
        string fee_type
        decimal fixed_amount
        decimal percentage_rate
        decimal min_amount
        decimal tier_threshold
        decimal fee_above_threshold
        timestamp promo_start_date
        timestamp promo_end_date
    }

    SYSTEM_CONFIGS {
        string config_key PK
        string config_value
        string description
        uuid updated_by FK
        timestamp updated_at
    }

    AUDIT_LOGS {
        uuid id PK
        string actor_id
        string actor_role
        string action
        string target_entity
        string reference_id
        string old_value
        string new_value
        string reason
        string payload_hash
        timestamp created_at
    }

    REFUND_REQUESTS {
        uuid id PK
        uuid payment_id FK
        uuid requested_by FK
        decimal refund_amount
        string status
        text reason
        uuid reviewed_by FK
        timestamp created_at
    }

    SETTLEMENT_FILES {
        uuid id PK
        uuid biller_id FK
        date settlement_date
        int total_records
        string status
        timestamp uploaded_at
    }

    SETTLEMENT_RECORDS {
        uuid id PK
        uuid settlement_file_id FK
        string biller_reference
        decimal amount
        string reported_status
        string match_status
    }

    NOTIFICATION_LOGS {
        uuid id PK
        uuid payment_id FK
        string channel
        string destination
        string status
        int retry_count
        timestamp sent_at
    }
```

### 4.2 Relational Schema Specifications (17 Tables)
The relational schema comprises **17 normalized tables**, fully exceeding the 10-table requirement set by Section 3.4 of the brief:
1. `USERS`: Core identities, tier classification (`BASIC`/`VERIFIED`), authorization role (`CUSTOMER`/`AGENT`/`SUPPORT`/`ADMIN`), and persistent `blocked_until` timestamps for fraud velocity locks.
2. `WALLETS`: Dual balances (`available_balance`, `held_balance`) in exact `DECIMAL(18, 4)`.
3. `LEDGER_TRANSACTIONS`: Header record grouping balancing entries for each monetary movement.
4. `LEDGER_ENTRIES`: Granular debit and credit lines linked to specific wallets and accounting codes.
5. `PAYMENTS`: Master payment records tracking financial components, lifecycle state, inquiry binding, and biller references.
6. `PAYMENT_STATE_HISTORY`: Chronological state audit log capturing every lifecycle jump with cause and acting identity (US-21).
7. `BILL_INQUIRIES`: Pre-payment quote ledger locking quoted fees against runtime configuration updates (Ambiguity 11).
8. `IDEMPOTENCY_KEYS`: Deduplication cache with composite primary key `(customer_id, idem_key)` and SHA-256 payload hashes.
9. `BILLERS`: Utility entities (ElectroCo, AquaCo, TopUpNet, NetCo) and integration protocols.
10. `BILLER_SERVICES`: Granular service catalog items defining input validation regex constraints.
11. `FEE_CONFIGURATIONS`: Rules engine parameters supporting flat fees, percentage rates, tiered internet thresholds (`tier_threshold`, `fee_above_threshold`), and promotional dates.
12. `SYSTEM_CONFIGS`: Key-value runtime configuration repository for limits, timeouts, rounding modes, and retry delays (US-24).
13. `AUDIT_LOGS`: Append-only compliance log capturing user and system actions, old/new value diffs, and rationale (US-25).
14. `REFUND_REQUESTS`: Customer dispute submissions and back-office review workflows (US-27).
15. `SETTLEMENT_FILES`: Batch settlement file metadata submitted by external billers (US-26).
16. `SETTLEMENT_RECORDS`: Individual line items extracted from settlement CSV files compared against PayLink ledgers.
17. `NOTIFICATION_LOGS`: Multi-channel notification delivery tracker recording retry counters and undelivered states (US-23).

### 4.3 Financial Integrity & Concurrency Constraints
- **Composite Idempotency Keys:** `IDEMPOTENCY_KEYS` enforces a composite primary key on `(customer_id, idem_key)`. In addition, `PAYMENTS` enforces a unique database constraint on `(customer_id, idempotency_key)` to eliminate multi-threaded double-debit vulnerabilities.
- **Strict Decimal Arithmetic:** Primitives `FLOAT` and `DOUBLE` are entirely excluded; all financial columns are typed `DECIMAL(18, 4)`.
- **System Actor Decoupling:** `AUDIT_LOGS.actor_id` is defined as a non-foreign-key string to permit automated system daemons (`SYSTEM:retry-15min`, `SYSTEM:nightly-recon`) without violating referential integrity.
- **Pessimistic Row Locking:** Balance updates and hold transitions execute under explicit `SELECT ... FOR UPDATE` row locks, guaranteeing isolation under 100+ concurrent requests.

---

## 5. Traceability Matrix (User Stories to Design Elements)

| User Story | Scope / Requirement | Primary Class | Database Table(s) | Use Case ID |
| :--- | :--- | :--- | :--- | :--- |
| **US-01** | Basic Registration | `User`, `Wallet` | `USERS`, `WALLETS` | `UC1` |
| **US-02** | KYC Tier Upgrade | `User` | `USERS` | `UC2` |
| **US-03** | Balance & History View | `Wallet`, `LedgerEntry` | `WALLETS`, `LEDGER_ENTRIES` | `UC3` |
| **US-04** | Wallet Top-Up (Card & Cash) | `Wallet`, `LedgerTransaction` | `WALLETS`, `LEDGER_TRANSACTIONS`, `LEDGER_ENTRIES` | `UC4`, `UC26` |
| **US-05** | Double-Entry Immutable Ledger | `LedgerTransaction`, `LedgerEntry` | `LEDGER_TRANSACTIONS`, `LEDGER_ENTRIES` | Part of all money flows |
| **US-06** | Biller Catalog Admin | `Biller`, `BillerService` | `BILLERS`, `BILLER_SERVICES` | `UC19` |
| **US-07** | Biller Discovery & Validation | `BillerService` | `BILLER_SERVICES` | `UC5` |
| **US-08** | Bill Debt Inquiry & Fee Preview | `BillerAdapter`, `BillInquiry` | `BILL_INQUIRIES`, `FEE_CONFIGURATIONS` | `UC6` |
| **US-09** | Bill Payment Initiation | `Payment`, `Wallet` | `PAYMENTS`, `WALLETS` | `UC7` |
| **US-10** | Strict Idempotency Handling | `IdempotencyRecord` | `IDEMPOTENCY_KEYS`, `PAYMENTS` | `UC9` |
| **US-11** | State Machine Transitions | `Payment`, `PaymentStateMachine` | `PAYMENTS`, `PAYMENT_STATE_HISTORY` | Pipeline Controller |
| **US-12** | Pre-Authorization Fund Hold | `Wallet.holdFunds()` | `WALLETS`, `LEDGER_TRANSACTIONS` | `UC11` |
| **US-13** | Biller Rejection & Hold Release | `Wallet.releaseHold()` | `WALLETS`, `LEDGER_TRANSACTIONS` | `UC13` |
| **US-14** | Biller Timeout & Retry Rules | `Payment`, `PaymentStateMachine` | `PAYMENTS`, `PAYMENT_STATE_HISTORY` | `UC23` |
| **US-15** | Multi-Protocol Adapters | `BillerAdapterFactory`, `BillerAdapter` | `BILLERS` | `UC12` |
| **US-16** | TopUpNet Async Webhook | `TopUpNetAdapter` | `PAYMENTS`, `PAYMENT_STATE_HISTORY` | `UC14` |
| **US-17** | Service Fees & Promotions | `FeeConfiguration` | `FEE_CONFIGURATIONS` | `UC6`, `UC7` |
| **US-18** | Agent Payment & Commission | `Payment`, `Wallet` | `PAYMENTS`, `WALLETS`, `LEDGER_TRANSACTIONS` | `UC8` |
| **US-19** | Single & Daily Limit Checks | `Payment`, `SystemConfig` | `USERS`, `PAYMENTS`, `SYSTEM_CONFIGS` | `UC10` |
| **US-20** | Velocity Fraud Check & Block | `User`, `Payment` | `USERS.blocked_until`, `PAYMENTS` | `UC10` |
| **US-21** | Support Transaction Search | `Payment`, `StateTransition` | `PAYMENTS`, `PAYMENT_STATE_HISTORY`, `NOTIFICATION_LOGS` | `UC15` |
| **US-22** | Support Account Block/Unblock | `User`, `AuditLog` | `USERS`, `AUDIT_LOGS` | `UC16` |
| **US-23** | Payment Notifications & Retry | `NotificationLog` | `NOTIFICATION_LOGS` | `UC24` |
| **US-24** | Runtime Configurations | `SystemConfig`, `FeeConfiguration` | `SYSTEM_CONFIGS`, `FEE_CONFIGURATIONS` | `UC20` |
| **US-25** | Immutable Audit Logging | `AuditLog` | `AUDIT_LOGS` | `UC25` |
| **US-26** | Nightly Settlement Recon | `SettlementFile`, `SettlementRecord` | `SETTLEMENT_FILES`, `SETTLEMENT_RECORDS` | `UC21` |
| **US-27** | Refund Request & Support Review | `RefundRequest` | `REFUND_REQUESTS`, `LEDGER_TRANSACTIONS` | `UC17`, `UC18` |
| **US-28** | Admin Daily Statistics | Admin Service | Aggregated queries over `PAYMENTS`, `LEDGER_ENTRIES` | `UC22` |

---

## 6. Prompt Engineering Log Entries for Student 2

As mandated by Section 5 of the brief, the following entries document interactions with AI assistants (Antigravity and Claude), highlighting critical engineering judgment, rejection of flawed suggestions, and architectural refinements:

| Date | Author | Stage | Tool and model | Prompt | Summary of answer | Verdict (accepted, fixed, rejected) and why |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-11-23 | Student 2 | Requirements (Part B) | Claude 3.5 Sonnet | `Review the PayLink specification for US-15 to US-28. Ensure full coverage of multi-protocol adapters, async webhooks, tiered fees, velocity rules, and nightly settlement reconciliation with Given/When/Then acceptance criteria.` | Generated 14 user stories matching FR-14 through FR-28. Suggested handling NetCo as an online live query service and omitting the 40% agent commission ledger reversal on refunds. | **Fixed & Improved:** Corrected NetCo to be modeled as an offline daily batch CSV reconciliation per Section 2.4. Explicitly added acceptance criteria for agent commission reversal upon refund approval (Ambiguity 8). |
| 2026-11-23 | Student 2 | Design (Use Case) | Antigravity (Gemini 3.8 Flash) | `Generate a comprehensive Use Case diagram in Mermaid for PayLink covering US-01 through US-28 with all actors and include/extend relationships.` | Provided a simple diagram with only Customer and Admin. Unquoted `<<include>>` tags caused syntax rendering errors in Mermaid. Failed to distinguish automated failure compensation from manual refund requests. | **Rejected & Corrected:** 1) Fixed syntax by enclosing labels in quotes (`"«include»"`); 2) Added missing actors (`SmsPush`, `Compliance Auditor`); 3) Added `UC23` (Unknown retry) and `UC26` (Agent cash top-up); 4) Separated automated compensation (`UC13` as `<<extend>>`) from human customer dispute requests (`UC17`). |
| 2026-11-23 | Student 2 | Design (Class Diagram) | Antigravity & Claude | `Design the Domain Class Diagram for PayLink. Ensure compliance with Design Patterns (Adapter, Factory, State) and financial double-entry ledger invariants.` | Suggested combining ledger entries into a single debit/credit record on the Payment entity and lacked a Factory pattern for biller adapters. TopUpNetAdapter lacked status polling capability. | **Fixed & Refined:** 1) Separated double-entry into `LedgerTransaction` (header) and `LedgerEntry` (lines); 2) Added `BillerAdapterFactory` demonstrating the Factory pattern (Section 3.4); 3) Added `StateTransition` composition to `Payment` for lifecycle auditing; 4) Added `queryStatus()` to `TopUpNetAdapter` to support Ambiguity 9 retries. |
| 2026-11-23 | Student 2 | Design (ER Diagram) | Claude 3.5 Sonnet & Antigravity | `Create the Entity-Relationship (ER) diagram in Mermaid for PayLink. Must exceed 10 tables, support exact decimals, composite idempotency keys, and tiered fees.` | Generated 10 tables but used single-string primary keys for idempotency, missed tiered threshold columns for NetCo fees, and lacked persistent storage for velocity blocks. | **Fixed & Expanded:** Expanded schema to 17 normalized tables: 1) Made `IDEMPOTENCY_KEYS` primary key composite `(customer_id, idem_key)`; 2) Added `BILL_INQUIRIES` to lock quoted fees (Ambiguity 11); 3) Added `tier_threshold` and `fee_above_threshold` to `FEE_CONFIGURATIONS`; 4) Added `SYSTEM_CONFIGS` for zero-downtime runtime administration (US-24); 5) Added `blocked_until` on `USERS`. |
