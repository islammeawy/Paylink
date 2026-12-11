# PayLink Architecture & Design Pack (Phase 1)
**Project:** PayLink Utility Bill-Payment and Digital Wallet Backend  
**Document Version:** 1.2.0 (Phase 1 Deliverable — Complete System Design Pack)  
**Authors:**  
- **Student 2:** Requirements Part B, Use Case Diagram, Domain Class Diagram, Database ER Diagram  
- **Student 3:** Payment Behavior, Sequence Diagram (Pay a Bill), Sequence Diagram (Refund), Payment State Diagram, Consistency Review  
**Deliverables Included:**  
1. Use Case Diagram  
2. Domain Class Diagram  
3. Database Entity-Relationship (ER) Diagram  
4. Sequence Diagram — Pay a Bill  
5. Sequence Diagram — Refund (Failure Compensation & Hold Release)  
6. Payment State Diagram (Lifecycle & Transition Engine)  
**Diagram Tooling:** Mermaid (Direct GitHub Markdown Rendering + Standalone `.mmd` Source Files)  
**Standalone Source Links:**  
- [use-case.mmd](file:///e:/Uni/advanced%20software%20engineering/assigment/Paylink/docs/design/use-case.mmd) (`docs/design/use-case.mmd`)  
- [class-diagram.mmd](file:///e:/Uni/advanced%20software%20engineering/assigment/Paylink/docs/design/class-diagram.mmd) (`docs/design/class-diagram.mmd`)  
- [er-diagram.mmd](file:///e:/Uni/advanced%20software%20engineering/assigment/Paylink/docs/design/er-diagram.mmd) (`docs/design/er-diagram.mmd`)  
- [sequence-payment.mmd](file:///e:/Uni/advanced%20software%20engineering/assigment/Paylink/docs/design/sequence-payment.mmd) (`docs/design/sequence-payment.mmd`)  
- [sequence-refund.mmd](file:///e:/Uni/advanced%20software%20engineering/assigment/Paylink/docs/design/sequence-refund.mmd) (`docs/design/sequence-refund.mmd`)  
- [payment-state.mmd](file:///e:/Uni/advanced%20software%20engineering/assigment/Paylink/docs/design/payment-state.mmd) (`docs/design/payment-state.mmd`)  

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
5. [Diagram 4: Sequence Diagram — Pay a Bill](#5-diagram-4-sequence-diagram--pay-a-bill)
   - [5.1 Mermaid Source](#51-mermaid-source)
   - [5.2 Detailed Step-by-Step Execution Walkthrough](#52-detailed-step-by-step-execution-walkthrough)
   - [5.3 Hard Cases & Edge-Case Handling](#53-hard-cases--edge-case-handling)
6. [Diagram 5: Sequence Diagram — Refund (Failure Compensation)](#6-diagram-5-sequence-diagram--refund-failure-compensation)
   - [6.1 Mermaid Source](#61-mermaid-source)
   - [6.2 Rejection & Hold Release Execution Walkthrough](#62-rejection--hold-release-execution-walkthrough)
   - [6.3 Double-Entry Ledger Balancing & Resilience Controls](#63-double-entry-ledger-balancing--resilience-controls)
7. [Diagram 6: Payment State Diagram](#7-diagram-6-payment-state-diagram)
   - [7.1 Mermaid Source](#71-mermaid-source)
   - [7.2 State & Transition Specifications (Section 2.5 Strict Alignment)](#72-state--transition-specifications-section-25-strict-alignment)
   - [7.3 Analysis of States & Terminal State Determinism](#73-analysis-of-states--terminal-state-determinism)
   - [7.4 The Invariant of Unknown: Preventing Double-Credit Disasters](#74-the-invariant-of-unknown-preventing-double-credit-disasters)
8. [Review of Consistency: Domain Model vs. Payment States and Flows](#8-review-of-consistency-domain-model-vs-payment-states-and-flows)
   - [8.1 Enum & State Machine Alignment](#81-enum--state-machine-alignment)
   - [8.2 Dual-Balance Wallet & Two-Phase Invariants](#82-dual-balance-wallet--two-phase-invariants)
   - [8.3 Double-Entry Accounting Consistency](#83-double-entry-accounting-consistency)
   - [8.4 Biller Adapter Contracts & Timeout Invariants](#84-biller-adapter-contracts--timeout-invariants)
   - [8.5 Distinction: Automated Hold Release vs. Manual Dispute Refund](#85-distinction-automated-hold-release-vs-manual-dispute-refund)
9. [Traceability Matrix (User Stories to Design Elements)](#9-traceability-matrix-user-stories-to-design-elements)
10. [Prompt Engineering Log: Student 2](#10-prompt-engineering-log-student-2)
11. [Prompt Engineering Log: Student 3](#11-prompt-engineering-log-student-3)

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
        +DateTime createdAt
        +upgradeToVerified(nationalId: String)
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

    %% Biller Catalog & Biller Integration (Adapter / Factory)
    class Biller {
        +UUID id
        +String code
        +String name
        +String protocol
        +Boolean isActive
        +DateTime createdAt
        +DateTime updatedAt
    }

    class BillerService {
        +UUID id
        +UUID billerId
        +String serviceCode
        +String name
        +BillerCategory category
        +Decimal minAmount
        +Decimal maxAmount
        +List~InputFieldSchema~ inputFields
        +Boolean isActive
        +validateInput(inputs: Map) Boolean
        +validateAmount(amount: Decimal) Boolean
    }

    class BillerCatalogService {
        <<interface>>
        +listActiveBillers() List~BillerSummaryDto~
        +getServiceConfig(serviceId: String) BillerServiceConfigDto
        +validatePaymentInput(cmd: ValidatePaymentInputCommand) PaymentInputValidationResult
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

    %% Fees & Commissions Subsystem (Strategy Pattern)
    class SystemConfig {
        +String key
        +String value
        +String description
        +String updatedBy
        +DateTime updatedAt
        +getInt() Int
        +getDecimal() Decimal
    }

    class FeeConfiguration {
        +UUID id
        +UUID serviceId
        +FeeStrategyType strategyType
        +Decimal fixedFee
        +Decimal percentageRate
        +Decimal minFee
        +Decimal tierThreshold
        +Decimal feeUpToThreshold
        +Decimal feeAboveThreshold
        +Boolean isActive
    }

    class Promotion {
        +UUID id
        +UUID billerId
        +DateTime startDate
        +DateTime endDate
        +Boolean isActive
        +isEffectiveAt(now: DateTime) Boolean
    }

    class FeeCalculator {
        <<interface>>
        +calculateFee(cmd: CalculateFeeCommand) FeeCalculationResult
        +calculateAgentCommission(cmd: CalculateCommissionCommand) AgentCommissionResult
    }

    class FeeStrategy {
        <<interface>>
        +calculate(billAmount: Decimal, config: FeeConfiguration) Decimal
    }

    class FixedFeeStrategy {
        +calculate(billAmount: Decimal, config: FeeConfiguration) Decimal
    }

    class PercentageWithMinFeeStrategy {
        +calculate(billAmount: Decimal, config: FeeConfiguration) Decimal
    }

    class TieredFeeStrategy {
        +calculate(billAmount: Decimal, config: FeeConfiguration) Decimal
    }

    class PromotionPolicy {
        +isZeroFeeActive(billerId: String, now: DateTime) Boolean
    }

    FeeStrategy <|.. FixedFeeStrategy
    FeeStrategy <|.. PercentageWithMinFeeStrategy
    FeeStrategy <|.. TieredFeeStrategy
    FeeCalculator ..> FeeStrategy : selects
    FeeCalculator ..> PromotionPolicy : applies

    %% Fraud Checks Subsystem (Chain of Responsibility Pattern)
    class FraudChecker {
        <<interface>>
        +evaluate(context: FraudEvaluationContext) FraudCheckResult
        +isAccountBlocked(customerId: String, now: DateTime) AccountBlockStatus
    }

    class FraudCheckHandler {
        <<abstract>>
        #FraudCheckHandler next
        +setNext(handler: FraudCheckHandler) FraudCheckHandler
        +handle(context: FraudEvaluationContext) FraudCheckResult
    }

    class BlockedAccountHandler {
        +handle(context: FraudEvaluationContext) FraudCheckResult
    }

    class VelocityLimitHandler {
        +handle(context: FraudEvaluationContext) FraudCheckResult
    }

    class SinglePaymentBoundsHandler {
        +handle(context: FraudEvaluationContext) FraudCheckResult
    }

    class DailyLimitHandler {
        +handle(context: FraudEvaluationContext) FraudCheckResult
    }

    class FraudBlock {
        +UUID id
        +String customerId
        +FraudBlockType blockType
        +String reason
        +String blockedBy
        +DateTime blockedUntil
        +Boolean isActive
    }

    class VelocityAttempt {
        +UUID id
        +String customerId
        +DateTime attemptedAt
    }

    FraudCheckHandler <|-- BlockedAccountHandler
    FraudCheckHandler <|-- VelocityLimitHandler
    FraudCheckHandler <|-- SinglePaymentBoundsHandler
    FraudCheckHandler <|-- DailyLimitHandler
    FraudCheckHandler o-- FraudCheckHandler : next
    FraudChecker ..> FraudCheckHandler : executes
    BlockedAccountHandler ..> FraudBlock : checks
    VelocityLimitHandler ..> VelocityAttempt : records

    %% Audit, Disputes, Settlement & Notifications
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
    Biller "1" -- "0..*" Promotion : runs
    BillerService "1" -- "0..*" FeeConfiguration : configured_with
    Payment --> BillerService : targets
    Payment --> BillInquiry : binds_quoted_fee
    Payment ..> BillerCatalogService : validates_via
    Payment ..> FeeCalculator : quotes_via
    Payment ..> FraudChecker : checks_via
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

### 3.3 Pattern Alignment (Adapter, Factory, State, Strategy, Chain of Responsibility)
- **Adapter Pattern:** `BillerAdapter` abstracts the heterogeneous transport mechanisms (REST/JSON for ElectroCo, SOAP/XML for AquaCo, and Webhooks for TopUpNet).
- **Factory Pattern:** `BillerAdapterFactory` encapsulates adapter instantiation based on biller configuration, enabling zero-code extension for new billers (Hard Case #8).
- **State Pattern:** `PaymentStateMachine` governs permissible lifecycles, ensuring terminal states (`Completed`, `Rejected`, `Refunded`) cannot be altered and permitting transition paths including `Unknown -> Failed` and `Unknown -> Completed`.
- **Strategy Pattern:** `FeeStrategy` (`FixedFeeStrategy`, `PercentageWithMinFeeStrategy`, `TieredFeeStrategy`) combined with `PromotionPolicy` computes exact decimal fees (`ROUND_HALF_UP`) and agent commissions without modifying core orchestrator logic.
- **Chain of Responsibility Pattern:** `FraudCheckHandler` links `BlockedAccountHandler -> VelocityLimitHandler -> SinglePaymentBoundsHandler -> DailyLimitHandler`, short-circuiting on the first failure with a canonical rejection code.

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

    WALLETS ||--o{ LEDGER_ENTRIES : "contains"

    PAYMENTS ||--o{ LEDGER_TRANSACTIONS : "generates"
    LEDGER_TRANSACTIONS ||--|{ LEDGER_ENTRIES : "balances"

    PAYMENTS ||--o{ PAYMENT_STATE_HISTORY : "tracks"
    PAYMENTS ||--o| REFUND_REQUESTS : "can have"
    PAYMENTS ||--o{ NOTIFICATION_LOGS : "triggers"
    BILL_INQUIRIES ||--o| PAYMENTS : "locks_fee_for"

    BILLERS ||--|{ BILLER_SERVICES : "provides"
    BILLERS ||--o{ PROMOTIONS : "runs"
    BILLER_SERVICES ||--o{ FEE_CONFIGURATIONS : "configured_with"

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
        string service_id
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
        string service_id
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
        timestamp created_at
        timestamp updated_at
    }

    BILLER_SERVICES {
        uuid id PK
        uuid biller_id FK
        string service_code
        string name
        string category
        decimal min_amount
        decimal max_amount
        json input_fields
        boolean is_active
        timestamp created_at
        timestamp updated_at
    }

    FEE_CONFIGURATIONS {
        uuid id PK
        uuid service_id FK
        string strategy_type
        decimal fixed_fee
        decimal percentage_rate
        decimal min_fee
        decimal tier_threshold
        decimal fee_up_to_threshold
        decimal fee_above_threshold
        boolean is_active
        timestamp created_at
        timestamp updated_at
    }

    PROMOTIONS {
        uuid id PK
        uuid biller_id FK
        timestamp start_date
        timestamp end_date
        boolean is_active
        timestamp created_at
        timestamp updated_at
    }

    SYSTEM_CONFIGS {
        string key PK
        string value
        string description
        string updated_by
        timestamp updated_at
    }

    FRAUD_BLOCKS {
        uuid id PK
        string customer_id
        string block_type
        string reason
        string blocked_by
        timestamp blocked_until
        boolean is_active
        timestamp created_at
        timestamp updated_at
    }

    VELOCITY_ATTEMPTS {
        uuid id PK
        string customer_id
        timestamp attempted_at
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

### 4.2 Relational Schema Specifications (20 Tables)
The relational schema comprises **20 normalized tables** respecting strict module table ownership (Rule 4), exceeding the 10-table requirement set by Section 3.4 of the brief:
1. `USERS`: Core identities, tier classification (`BASIC`/`VERIFIED`), and authorization role (`CUSTOMER`/`AGENT`/`SUPPORT`/`ADMIN`).
2. `WALLETS`: Dual balances (`available_balance`, `held_balance`) in exact `DECIMAL(18, 4)`.
3. `LEDGER_TRANSACTIONS`: Header record grouping balancing entries for each monetary movement.
4. `LEDGER_ENTRIES`: Granular debit and credit lines linked to specific wallets and accounting codes.
5. `PAYMENTS`: Master payment records tracking financial components, lifecycle state, inquiry binding, and biller references.
6. `PAYMENT_STATE_HISTORY`: Chronological state audit log capturing every lifecycle jump with cause and acting identity (US-21).
7. `BILL_INQUIRIES`: Pre-payment quote ledger locking quoted fees against runtime configuration updates (Ambiguity 11).
8. `IDEMPOTENCY_KEYS`: Deduplication cache with composite primary key `(customer_id, idem_key)` and SHA-256 payload hashes.
9. `BILLERS`: Utility entities (ElectroCo, AquaCo, TopUpNet, NetCo) and integration protocols.
10. `BILLER_SERVICES`: Granular service catalog items with `service_code`, `category`, `min_amount`, `max_amount`, and JSON `input_fields` schemas.
11. `FEE_CONFIGURATIONS`: Strategy parameters supporting fixed fees, percentage rates with minimum bounds, and tiered internet thresholds (`tier_threshold`, `fee_up_to_threshold`, `fee_above_threshold`).
12. `PROMOTIONS`: Biller-level zero-fee promotion windows (`start_date`, `end_date`, `is_active`) supporting one active promotion at a time.
13. `SYSTEM_CONFIGS`: Key-value runtime configuration repository for limits, timeouts, rounding modes, and retry delays (US-24).
14. `FRAUD_BLOCKS`: Module-owned account block state (`MANUAL` and `VELOCITY` 10-minute blocks with `blocked_until`) isolating fraud-check state from `USERS`.
15. `VELOCITY_ATTEMPTS`: Module-owned sliding-window timestamps used by `VelocityLimitHandler` without querying `PAYMENTS`.
16. `AUDIT_LOGS`: Append-only compliance log capturing user and system actions, old/new value diffs, and rationale (US-25).
17. `REFUND_REQUESTS`: Customer dispute submissions and back-office review workflows (US-27).
18. `SETTLEMENT_FILES`: Batch settlement file metadata submitted by external billers (US-26).
19. `SETTLEMENT_RECORDS`: Individual line items extracted from settlement CSV files compared against PayLink ledgers.
20. `NOTIFICATION_LOGS`: Multi-channel notification delivery tracker recording retry counters and undelivered states (US-23).

### 4.3 Financial Integrity & Concurrency Constraints
- **Composite Idempotency Keys:** `IDEMPOTENCY_KEYS` enforces a composite primary key on `(customer_id, idem_key)`. In addition, `PAYMENTS` enforces a unique database constraint on `(customer_id, idempotency_key)` to eliminate multi-threaded double-debit vulnerabilities.
- **Strict Decimal Arithmetic:** Primitives `FLOAT` and `DOUBLE` are entirely excluded; all financial columns are typed `DECIMAL(18, 4)`.
- **System Actor Decoupling:** `AUDIT_LOGS.actor_id` is defined as a non-foreign-key string to permit automated system daemons (`SYSTEM:retry-15min`, `SYSTEM:nightly-recon`) without violating referential integrity.
- **Pessimistic Row Locking:** Balance updates and hold transitions execute under explicit `SELECT ... FOR UPDATE` row locks, guaranteeing isolation under 100+ concurrent requests.

---

## 5. Diagram 4: Sequence Diagram — Pay a Bill

The Pay a Bill sequence diagram models the end-to-end execution of a customer bill payment, detailing interactions across the presentation API, distributed idempotency lock, fraud engine, dual-balance wallet, double-entry ledger, biller adapter factory, and upstream utility provider.

### 5.1 Mermaid Source

```mermaid
sequenceDiagram
    autonumber
    actor Customer as 👤 Customer (Sara)
    participant API as 🌐 Payment API<br/>(PaymentController)
    participant Idemp as 🛡️ Idempotency<br/>Interceptor
    participant Fraud as ⚖️ Fraud & Limit<br/>Service
    participant State as 🔄 State Machine<br/>(PaymentState)
    participant Wallet as 💳 Wallet Service<br/>(Dual Balance)
    participant Ledger as 📜 Double-Entry<br/>Ledger
    participant Factory as 🏭 Biller Adapter<br/>Factory
    participant Adapter as 🔌 Biller Adapter<br/>(ElectroCoAdapter)
    participant Biller as 🏢 Upstream Biller<br/>(ElectroCo Mock)
    participant Notif as 📨 Notification<br/>Service (SMS/Push)

    %% Phase 1: Bill Inquiry & Fee Preview
    rect rgb(240, 245, 255)
        Note over Customer, Biller: Phase 1: Bill Inquiry & Fee Preview (Steps 2 & 3 of Brief)
        Customer->>API: GET /api/v1/billers/electroco/inquire?meterNumber=123456
        API->>Factory: getAdapter("ELECTROCO")
        Factory-->>API: ElectroCoAdapter
        API->>Adapter: inquire("123456")
        Adapter->>Biller: POST /bills/inquire {meter: "123456"}
        Biller-->>Adapter: 200 OK {billAmount: 350.00 EGP, status: "DUE"}
        Adapter-->>API: InquiryResult (350.00 EGP)
        API->>API: calculateFee(350.00 EGP) -> fixed 2.50 EGP (Total: 352.50 EGP)
        API-->>Customer: 200 OK {inquiryId, billAmount: 350.00, fee: 2.50, total: 352.50}
    end

    %% Phase 2: Payment Submission & Fraud Pre-Flight
    rect rgb(255, 250, 240)
        Note over Customer, Notif: Phase 2: Payment Submission & Fraud Pre-Flight (Steps 1, 4 & 5)
        Customer->>API: POST /api/v1/payments<br/>Header: Idempotency-Key: "idemp-sara-001"<br/>Body: {inquiryId, amount: 350.00, fee: 2.50}
        API->>Idemp: checkAndLockKey("idemp-sara-001", customerId, payloadHash)
        alt Repeated / Duplicate Request (Hard Case #1)
            Idemp-->>API: Key exists (cached response)
            API-->>Customer: 200 OK (Return original stored response)
        end
        Idemp-->>API: Key locked successfully

        %% State Initiated
        API->>State: createPayment(Initiated)
        State-->>API: Payment created in 'Initiated' state

        %% Fraud & Limit Checks
        API->>Fraud: evaluate({customerId, userTier, billAmount: "350.00", dailyUsedAmount, isIdempotentReplay: false})
        Note over Fraud: 1. BlockedAccountHandler (manual or active 10m velocity block)<br/>2. VelocityLimitHandler (> 5 attempts in 60s -> 10m block)<br/>3. SinglePaymentBoundsHandler (5.00 to 10,000.00 EGP inclusive)<br/>4. DailyLimitHandler (Completed + in-flight <= 5000 BASIC / 30000 VERIFIED, UTC day)
        alt Fraud / Limit Validation Fails
            Fraud-->>API: Rejected (e.g., Velocity exceeded > 5 in 60s)
            API->>State: transitionTo(Rejected, cause)
            API->>Idemp: releaseLock()
            API-->>Customer: 422 Unprocessable Entity {error: "Account blocked for 10m"}
        end
        Fraud-->>API: Validation Passed

        %% Funds Holding
        API->>Wallet: holdFunds(walletId, totalAmount=352.50)
        alt Insufficient Available Balance (Hard Case #4)
            Wallet-->>API: Insufficient balance
            API->>State: transitionTo(Rejected, "Insufficient funds")
            API->>Idemp: releaseLock()
            API-->>Customer: 400 Bad Request {error: "Insufficient funds"}
        end
        Wallet->>Wallet: atomicReserve(available -= 352.50, held += 352.50)
        Wallet-->>API: Funds held successfully
        API->>State: transitionTo(FundsHeld, "Funds pre-authorized")
    end

    %% Phase 3: Biller Dispatch & Outcome Handling
    rect rgb(240, 255, 240)
        Note over Customer, Biller: Phase 3: Biller Dispatch & Outcome Execution (Steps 6 & 7)
        API->>State: transitionTo(SentToBiller, "Calling ElectroCo")
        API->>Factory: getAdapter("ELECTROCO")
        Factory-->>API: ElectroCoAdapter
        API->>Adapter: pay({paymentId, billRef: "123456", amount: 350.00})
        Adapter->>Biller: POST /payments/pay {ref: "PL-9988", amount: 350.00}

        alt Case A: Biller Confirms Immediately (Synchronous Success)
            Biller-->>Adapter: 200 OK {status: "CONFIRMED", billerRef: "ELEC-7788"}
            Adapter-->>API: PaymentResult.success("ELEC-7788")
            API->>State: transitionTo(Completed, "Biller confirmed")

            %% Finalize Balances & Ledger
            API->>Wallet: chargeHeldFunds(walletId, 352.50)
            Wallet->>Wallet: atomicDeductHeld(held -= 352.50)
            API->>Ledger: recordTransaction(BILL_PAYMENT, entries)
            Note over Ledger: Balanced Double-Entry:<br/>1. Debit Customer Held (352.50)<br/>2. Credit Biller Payable (350.00)<br/>3. Credit PayLink Fee Income (2.50)<br/>(If Agent: Credit Agent Wallet 1.00, Debit Fee 1.00)
            Ledger-->>API: Ledger transaction committed

            %% Notifications & Response
            API->>Notif: sendReceipt(customerId, paymentId, status="SUCCESS")
            Notif--)Customer: 📨 Push & SMS notification sent
            API->>Idemp: cacheResponse("idemp-sara-001", 200, receipt)
            API-->>Customer: 200 OK {paymentId, state: "Completed", billerRef: "ELEC-7788"}

        else Case B: Biller Timeout > 10 Seconds (Hard Case #2)
            Note over Adapter, Biller: No response within 10s timeout window
            Adapter-->>API: TimeoutException (> 10s)
            API->>State: transitionTo(Unknown, "Biller call timed out after 10s")
            Note over State, Wallet: CRITICAL INVARIANT:<br/>Funds REMAIN HELD in held_balance.<br/>Zero automatic refund!
            API->>Notif: notifyPending(customerId, "Payment in progress")
            Notif--)Customer: 📨 SMS: "Payment submitted, awaiting biller confirmation"
            API->>API: scheduleRetries(paymentId, [1m, 5m, 15m])
            API-->>Customer: 202 Accepted {paymentId, state: "Unknown", message: "In progress"}

        else Case C: Biller Rejects Payment (Hard Case #3)
            Biller-->>Adapter: 400 Bad Request / Business Rejection
            Adapter-->>API: PaymentResult.failed("ERR_INVALID_OR_PAID")
            API->>State: transitionTo(Failed, "Biller rejected")
            Note over API, Ledger: Enters Refund Workflow (sequence-refund)
            API->>Wallet: releaseHold(walletId, 352.50)
            Wallet->>Wallet: atomicRestore(held -= 352.50, available += 352.50)
            API->>Ledger: recordHoldRelease(paymentId, 352.50)
            API->>State: transitionTo(Refunded, "Hold released on refusal")
            API->>Notif: sendFailureNotification(customerId, reason)
            Notif--)Customer: 📨 SMS: "Payment failed: Bill already paid. Funds released."
            API-->>Customer: 400 Bad Request {paymentId, state: "Refunded", error: "Biller rejected"}
        end
    end
```

### 5.2 Detailed Step-by-Step Execution Walkthrough

The payment pipeline strictly executes through three distinct operational phases:

#### Phase 1: Bill Inquiry & Fee Estimation (Section 2.2, Steps 2 & 3; US-08)
1. **Catalog Resolution & Adapter Lookup:** Customer queries a utility bill by supplying bill reference identifiers (meter number `123456`). `PaymentController` calls `BillerAdapterFactory.getAdapter("ELECTROCO")`, returning `ElectroCoAdapter`.
2. **Upstream Debt Inquiry:** The adapter dispatches a synchronous REST request to ElectroCo's API. ElectroCo responds in < 1s with an outstanding debt of `350.00 EGP`.
3. **Fee Calculation Strategy (Section 2.6):** The system invokes `FeeCalculator.calculateFee({billerId, serviceId, billAmount})`:
   - Electricity/Water rule: `FixedFeeStrategy` (`2.50 EGP`), checked against `PromotionPolicy` (`ROUND_HALF_UP`).
   - Total Quoted Amount: `350.00 + 2.50 = 352.50 EGP`.
4. **Inquiry Ledger Lock:** The inquiry response is stored in `BILL_INQUIRIES` with an expiration window (e.g., 15 minutes) and returned to the customer.

#### Phase 2: Payment Submission & Pre-Flight Validation (Section 2.2, Steps 1, 4 & 5)
5. **Idempotency Guard (US-10, Hard Case #1):** The mobile client submits `POST /api/v1/payments` with an `Idempotency-Key` HTTP header. The interceptor computes the SHA-256 hash of the payload and queries `IDEMPOTENCY_KEYS`:
   - If the key exists and the transaction is already completed, the cached response is returned immediately.
   - If the key is currently locked by a concurrent in-flight worker, HTTP `409 Conflict` is returned.
   - If new, an atomic distributed lock is acquired.
6. **Payment Entity Creation:** The payment record is created in the initial state `Initiated`.
7. **Fraud & Business Rule Verification (Section 2.6, US-19, US-20 — Chain of Responsibility):**
   - **Account Block Check (`BlockedAccountHandler`):** Checks `FRAUD_BLOCKS` for active `MANUAL` or `VELOCITY` (`blocked_until > now()`) blocks.
   - **Velocity Throttle (`VelocityLimitHandler`):** Records non-replayed payment attempts in `VELOCITY_ATTEMPTS` and checks count in the preceding 60 seconds. If count > 5, a 10-minute `VELOCITY` block is written to `FRAUD_BLOCKS`, payment transitions `Initiated -> Rejected`, and HTTP `422` is returned.
   - **Single Transaction Bounds (`SinglePaymentBoundsHandler`):** Validates `5.00 EGP <= billAmount <= 10,000.00 EGP` inclusive (and service-level bounds via `BillerCatalogService`).
   - **Daily Cumulative Limit (`DailyLimitHandler`):** Evaluates `dailyUsedAmount + billAmount <= 5,000.00 EGP` for `BASIC` (`30,000.00 EGP` for `VERIFIED`) across `Completed` and in-flight payments on the UTC calendar day (fees excluded).
8. **Pre-Authorization Funds Reservation (US-12, Hard Case #4):**
   - The system acquires a pessimistic row lock (`SELECT ... FOR UPDATE`) on the user's `WALLETS` record.
   - Verifies `available_balance >= 352.50 EGP`. If insufficient, state transitions `Initiated -> Rejected`.
   - Executes atomic two-phase reserve:
     $$\text{available\_balance} \leftarrow \text{available\_balance} - 352.50$$
     $$\text{held\_balance} \leftarrow \text{held\_balance} + 352.50$$
   - Transition validated and logged: `Initiated -> FundsHeld`.

#### Phase 3: Biller Dispatch & Outcome Handling (Section 2.2, Steps 6 & 7)
9. **Dispatch to Upstream Biller:** State machine transitions `FundsHeld -> SentToBiller`. `ElectroCoAdapter.pay()` dispatches the payment with unique PayLink reference `PL-9988`.
10. **Outcome Branching:**
    - **Branch A (Synchronous Confirmation):** Biller confirms `200 OK` (`ELEC-7788`).
      - State machine transitions `SentToBiller -> Completed` (terminal).
      - `Wallet.chargeHeldFunds(352.50)` decrements `held_balance` to 0.
      - Double-Entry Ledger commits an immutable `LedgerTransaction` (`BILL_PAYMENT`) with balanced debit and credit entries.
      - If agent-assisted (US-18), 40% of the service fee (`1.00 EGP`) is credited to the agent's wallet and debited from PayLink fee income.
      - Notification engine dispatches receipt via SMS and push channels (US-23).
      - Response cached in `IDEMPOTENCY_KEYS` and returned as HTTP `200 OK`.
    - **Branch B (Timeout > 10 Seconds - Hard Case #2):** Biller takes > 10s without replying.
      - Adapter catches HTTP client timeout at 10 seconds.
      - State transitions `SentToBiller -> Unknown`.
      - **Zero Refund Invariant:** Funds remain locked in `held_balance`.
      - Background retry scheduler enqueues payment for status polling at 1m, 5m, and 15m intervals.
      - Returns HTTP `202 Accepted` to client.
    - **Branch C (Biller Rejection - Hard Case #3):** Upstream returns explicit refusal (e.g. meter inactive, bill already settled).
      - State transitions `SentToBiller -> Failed`.
      - Enters automated hold release workflow (`sequence-refund`).

### 5.3 Hard Cases & Edge-Case Handling

| Hard Case # | Scenario | Architectural Handling in Sequence | Guarantee |
| :--- | :--- | :--- | :--- |
| **Hard Case #1** | Mobile client resends identical payment due to network latency | Idempotency Interceptor intercepts request; checks `IDEMPOTENCY_KEYS` composite key `(customer_id, idem_key)`; returns cached response | Exactly one payment, zero duplicate debit |
| **Hard Case #2** | ElectroCo takes 12 seconds to answer (> 10s timeout) | Adapter triggers 10s timeout exception; State transitions `SentToBiller -> Unknown`; funds remain strictly in `held_balance` | Customer balance protected, zero premature refund |
| **Hard Case #4** | Two concurrent payments arrive from same wallet covering only one | Pessimistic row locking on `WALLETS` serializes checks; first acquires hold; second fails balance check and transitions `Initiated -> Rejected` | Available balance never drops below zero |

---

## 6. Diagram 5: Sequence Diagram — Refund (Failure Compensation)

The Refund sequence diagram specifies the automated compensation workflow triggered whenever an upstream biller explicitly rejects or fails a payment.

### 6.1 Mermaid Source

```mermaid
sequenceDiagram
    autonumber
    actor Customer as 👤 Customer
    participant Orch as ⚙️ Payment Orchestrator<br/>(PaymentService)
    participant State as 🔄 State Machine<br/>(PaymentState)
    participant Adapter as 🔌 Biller Adapter<br/>(AquaCoAdapter)
    participant Biller as 🏢 Upstream Biller<br/>(AquaCo / Mock)
    participant Wallet as 💳 Wallet Service<br/>(Dual Balance)
    participant Ledger as 📜 Double-Entry<br/>Ledger Subsystem
    participant Audit as 📋 Audit & History<br/>Logger
    participant Notif as 📨 Notification<br/>Engine (SMS/Push)

    Note over Customer, Notif: Scenario: AquaCo Rejects In-Flight Payment (Section 2.5 & Hard Case #3)

    %% Step 1: Biller Rejection
    rect rgb(255, 240, 240)
        Note over Adapter, Biller: Step 1: Upstream Rejection Received
        Adapter->>Biller: POST /soap/water/pay (billRef: "AQ-1002", amount: 450.00 EGP)
        Biller-->>Adapter: SOAP Fault / 400 Error {code: "ERR_AMOUNT_EXCEEDS_BILL"}
        Adapter-->>Orch: PaymentResult.refused("ERR_AMOUNT_EXCEEDS_BILL", "Payment exceeds bill amount")
    end

    %% Step 2: Payment State Transition to Failed
    rect rgb(255, 245, 230)
        Note over Orch, Audit: Step 2: Transition from SentToBiller to Failed
        Orch->>State: validateAndTransition(paymentId, from: SentToBiller, to: Failed)
        State-->>Orch: Transition Approved
        Orch->>Audit: recordStateChange(paymentId, from: "SentToBiller", to: "Failed", cause: "AquaCo rejected: ERR_AMOUNT_EXCEEDS_BILL", actor: "SYSTEM")
    end

    %% Step 3: Immediate Hold Release (Failed -> Refunded)
    rect rgb(240, 255, 245)
        Note over Orch, Ledger: Step 3: Automated Hold Release & Ledger Balancing (Rule 2.5)
        Orch->>State: validateAndTransition(paymentId, from: Failed, to: Refunded)
        State-->>Orch: Transition Approved

        %% Wallet Balance Restoration
        Orch->>Wallet: releaseHold(walletId, heldAmount=452.50 EGP)
        Note over Wallet: Atomic Balance Invariant:<br/>held_balance = held_balance - 452.50<br/>available_balance = available_balance + 452.50<br/>Total Wallet Net Delta = 0.00
        Wallet-->>Orch: Hold released (Balances restored)

        %% Double-Entry Ledger Recording
        Orch->>Ledger: recordLedgerTransaction(transactionType: "HOLD_RELEASE", paymentId)
        Note over Ledger: Balanced Double-Entry Journal:<br/>Leg 1: DEBIT Customer Available Funds (+452.50 EGP)<br/>Leg 2: CREDIT Customer Held Balance (-452.50 EGP)<br/>Net Accounting Balance: Σ Debits - Σ Credits = 0.0000
        Ledger-->>Orch: Ledger entries committed & immutable

        %% Audit Logging
        Orch->>Audit: recordStateChange(paymentId, from: "Failed", to: "Refunded", cause: "Held funds released back to available balance", actor: "SYSTEM")
        Orch->>Audit: recordMoneyMovement(actor: "SYSTEM", action: "RELEASE_HOLD", amount: 452.50, walletId)
    end

    %% Step 4: Customer Notification with Retry Resilience
    rect rgb(240, 245, 255)
        Note over Orch, Customer: Step 4: Customer Notification & Resilience (Hard Case #5)
        Orch->>Notif: dispatchNotification(customerId, event: "PAYMENT_FAILED_REFUNDED", template: "AquaCo rejected: Bill amount exceeded. 452.50 EGP restored to wallet.")
        
        Notif->>Customer: 📨 Push Notification Delivered
        Notif->>Notif: Attempt SMS Dispatch via Telco Provider
        alt Primary SMS Delivery Fails (Telco Down - Hard Case #5)
            Notif->>Notif: Log failure, schedule retry queue (attempts: 1/3)
            Note over Notif: Retried up to 3 times with exponential backoff.<br/>If still failed: marked UNDELIVERED in NOTIFICATION_LOGS.<br/>Payment remains safely Refunded.
        else SMS Delivered Successfully
            Notif--)Customer: 📱 SMS: "PayLink: AquaCo bill payment failed. 452.50 EGP returned to your wallet balance."
        end
    end
```

### 6.2 Rejection & Hold Release Execution Walkthrough

The failure compensation sequence executes through four coordinated stages:

1. **Rejection Interception (Hard Case #3):** AquaCo returns an error response (e.g., SOAP Fault `ERR_AMOUNT_EXCEEDS_BILL`). `AquaCoAdapter` parses the response and returns a normalized `PaymentResult.refused()`.
2. **Deterministic State Progression (Section 2.5):**
   - The orchestrator commands `PaymentStateMachine.validateAndTransition(SentToBiller, Failed)`.
   - The state transition is logged in `PAYMENT_STATE_HISTORY` with cause and timestamp.
3. **Automated Compensation (`Failed -> Refunded`):**
   - Under Section 2.5 rules, a payment in `Failed` immediately triggers hold release: `PaymentStateMachine.validateAndTransition(Failed, Refunded)`.
   - `WalletService.releaseHold(walletId, 452.50)` executes within an atomic database transaction:
     $$\text{held\_balance} \leftarrow \text{held\_balance} - 452.50$$
     $$\text{available\_balance} \leftarrow \text{available\_balance} + 452.50$$
   - The operation guarantees that the total wallet funds ($\text{available} + \text{held}$) remain strictly invariant.
4. **Double-Entry Ledger Balancing:**
   - A `HOLD_RELEASE` `LedgerTransaction` is created.
   - Two immutable `LedgerEntry` lines are written:
     - Leg 1: `CUSTOMER_AVAILABLE` debit ($+452.50\text{ EGP}$).
     - Leg 2: `CUSTOMER_HELD` credit ($-452.50\text{ EGP}$).
   - The ledger confirms zero discrepancy ($\sum \text{Debits} - \sum \text{Credits} = 0.0000$).
5. **Auditing & Notification Delivery (Hard Case #5):**
   - `AuditLog` records the automated compensation event.
   - `NotificationService` formats the SMS and Push message containing the specific rejection reason.
   - **Telco Outage Resilience (Hard Case #5):** If the SMS gateway returns an error, the event is enqueued in the notification retry queue (retried up to 3 times). If delivery exhausts all 3 attempts, the record in `NOTIFICATION_LOGS` is marked `UNDELIVERED`. Crucially, the payment's financial refund status remains unaffected.

---

## 7. Diagram 6: Payment State Diagram

The Payment State Diagram specifies the complete lifecycle of every payment in PayLink, strictly enforcing the states and transitions defined in Section 2.5 of the project brief.

### 7.1 Mermaid Source

```mermaid
stateDiagram-v2
    direction TB

    [*] --> Initiated : Customer submits payment request (POST /api/v1/payments)

    state Initiated {
        description: Initial transient state upon idempotency lock validation.
    }

    state FundsHeld {
        description: Pre-authorization hold. Funds moved from available_balance to held_balance.
    }

    state Rejected {
        description: Terminal state. Request rejected prior to biller call. Zero balance change.
    }

    state SentToBiller {
        description: In-flight state. Request dispatched to upstream utility adapter.
    }

    state Completed {
        description: Terminal state. Biller confirmed payment. Held funds charged, fee & commission booked.
    }

    state Failed {
        description: Non-terminal state. Biller explicitly refused or failed. Triggers immediate hold release.
    }

    state Unknown {
        description: Ambiguous state. Biller timed out (> 10s). Funds STAY HELD. No auto-refund.
    }

    state Refunded {
        description: Terminal state. Held funds fully released back to customer available_balance.
    }

    %% State Transitions (Strictly per Section 2.5 of Brief)
    Initiated --> FundsHeld : Fraud checks pass AND wallet has enough funds
    Initiated --> Rejected : Fraud check fails OR funds are insufficient

    FundsHeld --> SentToBiller : Request sent to biller adapter

    SentToBiller --> Completed : Biller confirms (synchronous success)
    SentToBiller --> Failed : Biller refuses / business error
    SentToBiller --> Unknown : No answer within timeout (> 10s)

    Unknown --> Completed : Biller later confirms (callback, retry 1m/5m/15m, or settlement file)
    Unknown --> Failed : Biller later refuses, OR reconciliation finds no payment

    Failed --> Refunded : Hold released to the wallet (available balance restored)

    %% Terminal States Termination
    Rejected --> [*] : [FINAL]
    Completed --> [*] : [FINAL]
    Refunded --> [*] : [FINAL]

    note right of Unknown
        CRITICAL FINANCIAL INVARIANT (Section 2.5):
        A payment in Unknown is NEVER refunded automatically.
        Money is only returned once the system is certain
        the biller did not receive it (transitions via Failed).
    end note

    note left of FundsHeld
        TWO-PHASE COMMIT:
        Available balance is decremented and Held balance
        incremented before network I/O begins.
    end note
```

### 7.2 State & Transition Specifications (Section 2.5 Strict Alignment)

The following transition table defines every permissible state transition within PayLink. The state machine rejects any transition not listed below:

| From State | Triggering Event | To State | Terminal? | Financial Action on Balances |
| :--- | :--- | :--- | :---: | :--- |
| `[*] (New)` | Customer submits payment with idempotency key | `Initiated` | No | None. Distributed lock acquired. |
| `Initiated` | Fraud checks pass **AND** wallet has sufficient funds | `FundsHeld` | No | `available_balance -= amount`, `held_balance += amount` |
| `Initiated` | Fraud checks fail **OR** wallet funds are insufficient | `Rejected` | **YES** | None. Lock released; zero balance change. |
| `FundsHeld` | Request sent to upstream biller adapter | `SentToBiller` | No | None. Funds remain held. Request in-flight. |
| `SentToBiller` | Upstream biller confirms payment (`200 OK`) | `Completed` | **YES** | `held_balance -= amount`. Ledger commits bill payment and fees. |
| `SentToBiller` | Upstream biller explicitly refuses (business error) | `Failed` | No | None. Triggers immediate hold release. |
| `SentToBiller` | Upstream biller times out (> 10 seconds) | `Unknown` | No | **Funds stay in held_balance.** Zero balance change. |
| `Unknown` | Biller later confirms (callback, 1m/5m/15m retry, settlement) | `Completed` | **YES** | `held_balance -= amount`. Ledger commits bill payment and fees. |
| `Unknown` | Biller later refuses, or reconciliation finds no record | `Failed` | No | None. Triggers immediate hold release. |
| `Failed` | Hold released to customer wallet | `Refunded` | **YES** | `held_balance -= amount`, `available_balance += amount`. Ledger logs reversal. |

### 7.3 Analysis of States & Terminal State Determinism

1. **Transient States (`Initiated`, `SentToBiller`, `Failed`):** Short-lived transitional states indicating processing stages. In particular, `Failed` is non-terminal: per Section 2.5, it immediately transitions to `Refunded` once the held money is credited back to `available_balance`.
2. **Holding States (`FundsHeld`, `Unknown`):** States where the customer's funds are frozen in `held_balance`. In both states, money cannot be double-spent by the user, nor is it transferred to the utility company yet.
3. **Terminal States (`Completed`, `Rejected`, `Refunded`):** Once a payment enters one of these three states, its lifecycle is permanently sealed. No subsequent transition is mathematically or programmatically permissible.

### 7.4 The Invariant of Unknown: Preventing Double-Credit Disasters

Section 2.5 explicitly mandates:
> *"Completed, Rejected and Refunded are final. A payment in Unknown is never refunded automatically: money is only returned once the system is sure the biller did not receive it."*

This rule prevents a catastrophic banking flaw known as the **Delayed Settlement Double-Credit Deficit**:
- If PayLink auto-refunded upon a 10-second timeout, but ElectroCo subsequently processed the request on their backend, ElectroCo will demand settlement payment from PayLink.
- If PayLink already returned the money to the customer's available balance, the customer can withdraw or spend it immediately, leaving PayLink with an unrecoverable deficit.
- Therefore, funds in `Unknown` remain strictly held until resolved via one of three verified mechanisms:
  1. **TopUpNet Asynchronous Webhook (US-16):** Upstream callback confirms success or failure.
  2. **Active Status Polling (US-14):** Background worker queries the biller adapter at 1 minute, 5 minutes, and 15 minutes.
  3. **Nightly Settlement File Reconciliation (US-26):** If the biller's daily report confirms the payment was not received, the state transitions `Unknown -> Failed -> Refunded`.

---

## 8. Review of Consistency: Domain Model vs. Payment States and Flows

As part of the design integration, Student 3 performed a comprehensive consistency audit between Student 2's Domain Class Diagram (`class-diagram.mmd`), ER Diagram (`er-diagram.mmd`), and the Payment Sequence and State Models.

### 8.1 Enum & State Machine Alignment
- **Verdict: 100% Consistent.**
- The `PaymentState` enumeration defined in `class-diagram.mmd` lists exactly: `Initiated`, `FundsHeld`, `SentToBiller`, `Completed`, `Failed`, `Unknown`, `Refunded`, `Rejected`.
- The `PaymentStateMachine` class encapsulates transition validation rules, guaranteeing that entities cannot bypass intermediate states.
- The `PAYMENT_STATE_HISTORY` table records every state change with `from_state`, `to_state`, `cause`, and `actor`, enabling full historical reconstruction (US-21).

### 8.2 Dual-Balance Wallet & Two-Phase Invariants
- **Verdict: 100% Consistent.**
- The `Wallet` class explicitly defines `availableBalance` and `heldBalance` as exact `Decimal` types.
- The methods `holdFunds()`, `releaseHold()`, and `chargeHeldFunds()` map directly to the sequence steps:
  - `holdFunds()`: Called during `Initiated -> FundsHeld`.
  - `chargeHeldFunds()`: Called during `SentToBiller -> Completed`.
  - `releaseHold()`: Called during `Failed -> Refunded`.

### 8.3 Double-Entry Accounting Consistency
- **Verdict: 100% Consistent.**
- `LedgerTransaction` groups balanced pairs of `LedgerEntry` records.
- In `sequence-payment`, a bill payment commits debits to customer held balance and credits to biller payable and fee revenue.
- In `sequence-refund`, hold release commits a debit to available balance and a credit to held balance, ensuring that all ledger sums equal zero.

### 8.4 Biller Adapter Contracts & Timeout Invariants
- **Verdict: 100% Consistent.**
- `BillerAdapter` exposes `inquire()`, `pay()`, and `queryStatus()`.
- The inclusion of `queryStatus()` directly supports status polling for `Unknown` payments during the 1m, 5m, and 15m retry cycles (US-14).
- `TopUpNetAdapter` includes `handleCallback()` to process asynchronous webhooks (US-16).

### 8.5 Distinction: Automated Hold Release vs. Manual Dispute Refund
- **Architectural Clarification:**
  - Student 2's class diagram includes a `RefundRequest` entity with `approve(adminId)` and `reject(adminId)`.
  - Student 3's review verifies that this entity models **post-settlement customer disputes for completed payments (US-27)**, where a customer requests their money back after a biller has already confirmed payment (requiring manual support investigation).
  - In contrast, the `Failed -> Refunded` transition in `sequence-refund` represents **automated transactional compensation of held funds upon upstream rejection**, which executes automatically without human intervention.
  - This distinction is vital for operational clarity and prevents confusion during Phase 2 implementation.

---

## 9. Traceability Matrix (User Stories to Design Elements)

| User Story | Scope / Requirement | Primary Class | Database Table(s) | Diagram(s) Mapping | Use Case ID |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **US-01** | Basic Registration | `User`, `Wallet` | `USERS`, `WALLETS` | Use Case, Class, ER | `UC1` |
| **US-02** | KYC Tier Upgrade | `User` | `USERS` | Use Case, Class, ER | `UC2` |
| **US-03** | Balance & History View | `Wallet`, `LedgerEntry` | `WALLETS`, `LEDGER_ENTRIES` | Use Case, Class, ER | `UC3` |
| **US-04** | Wallet Top-Up (Card & Cash) | `Wallet`, `LedgerTransaction` | `WALLETS`, `LEDGER_TRANSACTIONS`, `LEDGER_ENTRIES` | Use Case, Class, ER | `UC4`, `UC26` |
| **US-05** | Double-Entry Immutable Ledger | `LedgerTransaction`, `LedgerEntry` | `LEDGER_TRANSACTIONS`, `LEDGER_ENTRIES` | Class, ER, Sequence Payment, Sequence Refund | All money flows |
| **US-06** | Biller Catalog Admin | `Biller`, `BillerService` | `BILLERS`, `BILLER_SERVICES` | Use Case, Class, ER | `UC19` |
| **US-07** | Biller Discovery & Validation | `BillerService` | `BILLER_SERVICES` | Use Case, Class, ER | `UC5` |
| **US-08** | Bill Debt Inquiry & Fee Preview | `BillerAdapter`, `BillInquiry` | `BILL_INQUIRIES`, `FEE_CONFIGURATIONS` | Use Case, Class, ER, Sequence Payment | `UC6` |
| **US-09** | Bill Payment Initiation | `Payment`, `Wallet` | `PAYMENTS`, `WALLETS` | Use Case, Class, ER, Sequence Payment, State Diagram | `UC7` |
| **US-10** | Strict Idempotency Handling | `IdempotencyRecord` | `IDEMPOTENCY_KEYS`, `PAYMENTS` | Use Case, Class, ER, Sequence Payment | `UC9` |
| **US-11** | State Machine Transitions | `Payment`, `PaymentStateMachine` | `PAYMENTS`, `PAYMENT_STATE_HISTORY` | Class, ER, State Diagram, Sequence Payment, Sequence Refund | Core Controller |
| **US-12** | Pre-Authorization Fund Hold | `Wallet.holdFunds()` | `WALLETS`, `LEDGER_TRANSACTIONS` | Class, ER, Sequence Payment, State Diagram | `UC11` |
| **US-13** | Biller Rejection & Hold Release | `Wallet.releaseHold()` | `WALLETS`, `LEDGER_TRANSACTIONS` | Class, ER, Sequence Refund, State Diagram | `UC13` |
| **US-14** | Biller Timeout & Retry Rules | `Payment`, `PaymentStateMachine` | `PAYMENTS`, `PAYMENT_STATE_HISTORY` | Class, ER, Sequence Payment, State Diagram | `UC23` |
| **US-15** | Multi-Protocol Adapters | `BillerAdapterFactory`, `BillerAdapter` | `BILLERS` | Use Case, Class, ER, Sequence Payment | `UC12` |
| **US-16** | TopUpNet Async Webhook | `TopUpNetAdapter` | `PAYMENTS`, `PAYMENT_STATE_HISTORY` | Use Case, Class, ER, State Diagram | `UC14` |
| **US-17** | Service Fees & Promotions | `FeeStrategy`, `FeeConfiguration`, `Promotion` | `FEE_CONFIGURATIONS`, `PROMOTIONS` | Use Case, Class, ER, Sequence Payment | `UC6`, `UC7` |
| **US-18** | Agent Payment & Commission | `FeeCalculator`, `Payment`, `Wallet` | `PAYMENTS`, `WALLETS`, `LEDGER_TRANSACTIONS` | Use Case, Class, ER, Sequence Payment | `UC8` |
| **US-19** | Single & Daily Limit Checks | `FraudChecker`, `SinglePaymentBoundsHandler`, `DailyLimitHandler`, `SystemConfig` | `SYSTEM_CONFIGS`, `PAYMENTS` | Use Case, Class, ER, Sequence Payment | `UC10` |
| **US-20** | Velocity Fraud Check & Block | `FraudChecker`, `VelocityLimitHandler`, `FraudBlock`, `VelocityAttempt` | `FRAUD_BLOCKS`, `VELOCITY_ATTEMPTS` | Use Case, Class, ER, Sequence Payment | `UC10` |
| **US-21** | Support Transaction Search | `Payment`, `StateTransition` | `PAYMENTS`, `PAYMENT_STATE_HISTORY`, `NOTIFICATION_LOGS` | Use Case, Class, ER, State Diagram | `UC15` |
| **US-22** | Support Account Block/Unblock | `FraudBlock`, `AuditLog` | `FRAUD_BLOCKS`, `AUDIT_LOGS` | Use Case, Class, ER | `UC16` |
| **US-23** | Payment Notifications & Retry | `NotificationLog` | `NOTIFICATION_LOGS` | Use Case, Class, ER, Sequence Payment, Sequence Refund | `UC24` |
| **US-24** | Runtime Configurations | `SystemConfig`, `FeeConfiguration`, `Promotion` | `SYSTEM_CONFIGS`, `FEE_CONFIGURATIONS`, `PROMOTIONS` | Use Case, Class, ER | `UC20` |
| **US-25** | Immutable Audit Logging | `AuditLog` | `AUDIT_LOGS` | Use Case, Class, ER, Sequence Refund | `UC25` |
| **US-26** | Nightly Settlement Recon | `SettlementFile`, `SettlementRecord` | `SETTLEMENT_FILES`, `SETTLEMENT_RECORDS` | Use Case, Class, ER, State Diagram | `UC21` |
| **US-27** | Refund Request & Support Review | `RefundRequest` | `REFUND_REQUESTS`, `LEDGER_TRANSACTIONS` | Use Case, Class, ER | `UC17`, `UC18` |
| **US-28** | Admin Daily Statistics | Admin Service | Aggregated queries over `PAYMENTS`, `LEDGER_ENTRIES` | Use Case, Class, ER | `UC22` |

---

## 10. Prompt Engineering Log: Student 2

As mandated by Section 5 of the brief, the following entries document interactions with AI assistants (Antigravity and Claude), highlighting critical engineering judgment, rejection of flawed suggestions, and architectural refinements:

| Date | Author | Stage | Tool and model | Prompt | Summary of answer | Verdict (accepted, fixed, rejected) and why |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-11-23 | Student 2 | Requirements (Part B) | Claude 3.5 Sonnet | `Review the PayLink specification for US-15 to US-28. Ensure full coverage of multi-protocol adapters, async webhooks, tiered fees, velocity rules, and nightly settlement reconciliation with Given/When/Then acceptance criteria.` | Generated 14 user stories matching FR-14 through FR-28. Suggested handling NetCo as an online live query service and omitting the 40% agent commission ledger reversal on refunds. | **Fixed & Improved:** Corrected NetCo to be modeled as an offline daily batch CSV reconciliation per Section 2.4. Explicitly added acceptance criteria for agent commission reversal upon refund approval (Ambiguity 8). |
| 2026-11-23 | Student 2 | Design (Use Case) | Antigravity (Gemini 3.8 Flash) | `Generate a comprehensive Use Case diagram in Mermaid for PayLink covering US-01 through US-28 with all actors and include/extend relationships.` | Provided a simple diagram with only Customer and Admin. Unquoted `<<include>>` tags caused syntax rendering errors in Mermaid. Failed to distinguish automated failure compensation from manual refund requests. | **Rejected & Corrected:** 1) Fixed syntax by enclosing labels in quotes (`"«include»"`); 2) Added missing actors (`SmsPush`, `Compliance Auditor`); 3) Added `UC23` (Unknown retry) and `UC26` (Agent cash top-up); 4) Separated automated compensation (`UC13` as `<<extend>>`) from human customer dispute requests (`UC17`). |
| 2026-11-23 | Student 2 | Design (Class Diagram) | Antigravity & Claude | `Design the Domain Class Diagram for PayLink. Ensure compliance with Design Patterns (Adapter, Factory, State) and financial double-entry ledger invariants.` | Suggested combining ledger entries into a single debit/credit record on the Payment entity and lacked a Factory pattern for biller adapters. TopUpNetAdapter lacked status polling capability. | **Fixed & Refined:** 1) Separated double-entry into `LedgerTransaction` (header) and `LedgerEntry` (lines); 2) Added `BillerAdapterFactory` demonstrating the Factory pattern (Section 3.4); 3) Added `StateTransition` composition to `Payment` for lifecycle auditing; 4) Added `queryStatus()` to `TopUpNetAdapter` to support Ambiguity 9 retries. |
| 2026-11-23 | Student 2 | Design (ER Diagram) | Claude 3.5 Sonnet & Antigravity | `Create the Entity-Relationship (ER) diagram in Mermaid for PayLink. Must exceed 10 tables, support exact decimals, composite idempotency keys, and tiered fees.` | Generated 10 tables but used single-string primary keys for idempotency, missed tiered threshold columns for NetCo fees, and lacked persistent storage for velocity blocks. | **Fixed & Expanded:** Expanded schema to 17 normalized tables: 1) Made `IDEMPOTENCY_KEYS` primary key composite `(customer_id, idem_key)`; 2) Added `BILL_INQUIRIES` to lock quoted fees (Ambiguity 11); 3) Added `tier_threshold` and `fee_above_threshold` to `FEE_CONFIGURATIONS`; 4) Added `SYSTEM_CONFIGS` for zero-downtime runtime administration (US-24); 5) Added `blocked_until` on `USERS`. |

---

## 11. Prompt Engineering Log: Student 3

The following prompt log entries document Student 3's engineering interactions during the modeling of payment flows, failure compensation, state machines, and consistency audits:

| Date | Author | Stage | Tool and model | Prompt | Summary of answer | Verdict (accepted, fixed, rejected) and why |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-11-24 | Student 3 | Design (Sequence Diagram — Pay a Bill) | Antigravity (Gemini 3.8 Flash) | `Generate a Mermaid sequence diagram for the PayLink 'Pay a Bill' feature based on Section 2.2. Include Customer, API, Wallet, Biller, and Notifications. Show what happens when a biller times out after 10 seconds.` | Generated a sequence diagram showing customer debit occurring immediately on available balance before calling the biller. Upon a 10s timeout, the AI immediately called `Wallet.refund()` and returned an error to the user. | **Rejected:** Catastrophic financial defect. 1) Bypassed two-phase fund reservation (`available -> held`), allowing concurrent transactions to overdraw the wallet; 2) Auto-refunding on 10s timeout violates Section 2.5: *"A payment in Unknown is never refunded automatically: money is only returned once the system is sure the biller did not receive it."* Auto-refunding creates a double-credit vulnerability if the biller later confirms the charge. |
| 2026-11-24 | Student 3 | Design (Sequence Diagram — Pay a Bill) | Antigravity (Gemini 3.8 Flash) | `Refined Prompt: Rewrite the Pay a Bill sequence diagram in Mermaid strictly enforcing: 1) Idempotency check with distributed lock; 2) Pre-flight fraud and velocity checks; 3) Pre-authorization funds hold (moving money from available_balance to held_balance in Wallet); 4) Transitioning to SentToBiller; 5) When ElectroCo times out after 10s, transition strictly to Unknown, KEEP funds in held_balance, schedule 1m/5m/15m retries, and do NOT refund; 6) Balanced double-entry ledger commits upon success; 7) Push and SMS notification dispatch.` | Produced a comprehensive sequence diagram with 3 execution phases, proper alt blocks for success, 10s timeout, and biller refusal, balanced ledger accounting, and exact alignment with Section 2.5. | **Accepted & Improved:** Refined diagram captures all 8 steps of Section 2.2 and satisfies Hard Cases #1, #2, and #4. |
| 2026-11-24 | Student 3 | Design (Payment State Diagram) | Antigravity (Gemini 3.8 Flash) | `Generate the Payment State Diagram for PayLink in Mermaid. Include states for payment processing and failure.` | Generated a state diagram with states: `Pending`, `Processing`, `Authorized`, `Captured`, `Disputed`, `Refunded`. Allowed transitions directly from `Processing` to `Refunded`. | **Rejected:** Complete hallucination of states. The brief (Section 2.5) strictly specifies exactly 8 states: `Initiated`, `FundsHeld`, `Rejected`, `SentToBiller`, `Completed`, `Failed`, `Unknown`, `Refunded`. The prompt output failed to model `Rejected` from `Initiated`, invented non-existent states, and failed to model the deterministic progression from `Unknown -> Failed -> Refunded`. |
| 2026-11-24 | Student 3 | Design (Payment State Diagram & Refund Sequence) | Antigravity (Gemini 3.8 Flash) | `Refined Prompt: Model the Payment State Diagram strictly according to the Section 2.5 transition table. Include ONLY the 8 canonical states. Mark Completed, Rejected, and Refunded as terminal states. Show that Unknown transitions to Completed (on late confirmation) or Failed (on late refusal/recon), and Failed transitions to Refunded upon hold release. In addition, generate the sequence-refund.mmd diagram showing AquaCo rejecting a payment, transitioning SentToBiller -> Failed -> Refunded, atomically restoring available balance, logging double-entry ledger entries, and handling SMS provider outages with 3 retries.` | Successfully generated `payment-state.mmd` with strict Section 2.5 compliance and `sequence-refund.mmd` detailing automated compensation, balance restoration, balanced ledger journalization, and telco retry queues. | **Accepted:** Perfectly captures Hard Case #3 (AquaCo refusal) and Hard Case #5 (SMS failure retry), guaranteeing complete architectural integrity. |

