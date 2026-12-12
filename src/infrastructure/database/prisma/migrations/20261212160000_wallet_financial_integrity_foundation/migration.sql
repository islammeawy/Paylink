-- Accounts & Wallet enums
CREATE TYPE "AccountVerificationLevel" AS ENUM ('BASIC', 'VERIFIED');
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'BLOCKED', 'CLOSED');
CREATE TYPE "AccountRole" AS ENUM ('CUSTOMER', 'AGENT', 'SUPPORT', 'ADMIN');
CREATE TYPE "LedgerDirection" AS ENUM ('DEBIT', 'CREDIT');
CREATE TYPE "LedgerAccountType" AS ENUM (
    'CUSTOMER_AVAILABLE',
    'CUSTOMER_HELD',
    'BILLER_PAYABLE',
    'FEE_INCOME',
    'AGENT_WALLET',
    'SUSPENSE'
);
CREATE TYPE "LedgerEntryType" AS ENUM (
    'TOP_UP',
    'HOLD_PLACED',
    'HOLD_CAPTURED',
    'HOLD_RELEASED',
    'BILL_PAYMENT',
    'AGENT_COMMISSION',
    'REFUND',
    'ADJUSTMENT'
);

-- Accounts and wallet tables
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "phone_number" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "national_id" TEXT,
    "tier" "AccountVerificationLevel" NOT NULL DEFAULT 'BASIC',
    "status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "role" "AccountRole" NOT NULL DEFAULT 'CUSTOMER',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "users_phone_number_key" UNIQUE ("phone_number")
);

CREATE INDEX "users_status_role_idx" ON "users"("status", "role");

CREATE TABLE "wallets" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EGP',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "wallets_user_id_key" UNIQUE ("user_id"),
    CONSTRAINT "wallets_currency_check" CHECK ("currency" = 'EGP'),
    CONSTRAINT "wallets_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ledger_transactions" (
    "id" TEXT NOT NULL,
    "payment_id" TEXT,
    "transaction_type" "LedgerEntryType" NOT NULL,
    "reference" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_transactions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ledger_transactions_reference_check" CHECK (length(trim("reference")) > 0),
    CONSTRAINT "ledger_transactions_reason_check" CHECK (length(trim("reason")) > 0)
);

CREATE INDEX "ledger_transactions_payment_id_created_at_idx"
    ON "ledger_transactions"("payment_id", "created_at");
CREATE INDEX "ledger_transactions_reference_idx" ON "ledger_transactions"("reference");

CREATE TABLE "ledger_entries" (
    "id" TEXT NOT NULL,
    "transaction_id" TEXT NOT NULL,
    "wallet_id" TEXT,
    "account_type" "LedgerAccountType" NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "entry_type" "LedgerEntryType" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ledger_entries_amount_check" CHECK ("amount" > 0),
    CONSTRAINT "ledger_entries_wallet_check" CHECK (
        ("account_type" IN ('CUSTOMER_AVAILABLE', 'CUSTOMER_HELD', 'AGENT_WALLET') AND "wallet_id" IS NOT NULL)
        OR ("account_type" NOT IN ('CUSTOMER_AVAILABLE', 'CUSTOMER_HELD', 'AGENT_WALLET') AND "wallet_id" IS NULL)
    ),
    CONSTRAINT "ledger_entries_transaction_id_fkey"
        FOREIGN KEY ("transaction_id") REFERENCES "ledger_transactions"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ledger_entries_wallet_id_fkey"
        FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ledger_entries_wallet_id_created_at_idx"
    ON "ledger_entries"("wallet_id", "created_at");
CREATE INDEX "ledger_entries_transaction_id_direction_idx"
    ON "ledger_entries"("transaction_id", "direction");
CREATE INDEX "ledger_entries_account_type_entry_type_idx"
    ON "ledger_entries"("account_type", "entry_type");

-- Payment Processing enums and tables
CREATE TYPE "PaymentState" AS ENUM (
    'INITIATED',
    'FUNDS_HELD',
    'REJECTED',
    'SENT_TO_BILLER',
    'COMPLETED',
    'FAILED',
    'UNKNOWN',
    'REFUNDED'
);
CREATE TYPE "IdempotencyStatus" AS ENUM ('PROCESSING', 'COMPLETED', 'FAILED');
CREATE TYPE "RefundStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'COMPLETED');

CREATE TABLE "bill_inquiries" (
    "id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "service_id" TEXT NOT NULL,
    "bill_reference" TEXT NOT NULL,
    "bill_amount" DECIMAL(18,4) NOT NULL,
    "fee_amount" DECIMAL(18,4) NOT NULL,
    "total_amount" DECIMAL(18,4) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bill_inquiries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bill_inquiries_bill_amount_check" CHECK ("bill_amount" >= 0),
    CONSTRAINT "bill_inquiries_fee_amount_check" CHECK ("fee_amount" >= 0),
    CONSTRAINT "bill_inquiries_total_amount_check"
        CHECK ("total_amount" = "bill_amount" + "fee_amount"),
    CONSTRAINT "bill_inquiries_customer_id_fkey"
        FOREIGN KEY ("customer_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "bill_inquiries_customer_id_created_at_idx"
    ON "bill_inquiries"("customer_id", "created_at");
CREATE INDEX "bill_inquiries_expires_at_idx" ON "bill_inquiries"("expires_at");

CREATE TABLE "payments" (
    "id" TEXT NOT NULL,
    "inquiry_id" TEXT,
    "customer_id" TEXT NOT NULL,
    "agent_id" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "service_id" TEXT NOT NULL,
    "biller_code" TEXT NOT NULL,
    "bill_amount" DECIMAL(18,4) NOT NULL,
    "fee_amount" DECIMAL(18,4) NOT NULL,
    "total_amount" DECIMAL(18,4) NOT NULL,
    "state" "PaymentState" NOT NULL DEFAULT 'INITIATED',
    "biller_reference" TEXT,
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payments_amounts_check"
        CHECK ("bill_amount" >= 0 AND "fee_amount" >= 0 AND "total_amount" = "bill_amount" + "fee_amount"),
    CONSTRAINT "payments_customer_idempotency_key"
        UNIQUE ("customer_id", "idempotency_key"),
    CONSTRAINT "payments_biller_reference_key"
        UNIQUE ("biller_code", "biller_reference"),
    CONSTRAINT "payments_customer_id_fkey"
        FOREIGN KEY ("customer_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "payments_inquiry_id_fkey"
        FOREIGN KEY ("inquiry_id") REFERENCES "bill_inquiries"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "payments_customer_id_created_at_idx" ON "payments"("customer_id", "created_at");
CREATE INDEX "payments_state_updated_at_idx" ON "payments"("state", "updated_at");
CREATE INDEX "payments_biller_reference_idx" ON "payments"("biller_reference");
 
CREATE TABLE "payment_state_history" (
    "id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "from_state" "PaymentState" NOT NULL,
    "to_state" "PaymentState" NOT NULL,
    "cause" TEXT NOT NULL,
    "actor_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_state_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_state_history_cause_check" CHECK (length(trim("cause")) > 0),
    CONSTRAINT "payment_state_history_payment_id_fkey"
        FOREIGN KEY ("payment_id") REFERENCES "payments"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "payment_state_history_payment_id_created_at_idx"
    ON "payment_state_history"("payment_id", "created_at");

CREATE TABLE "idempotency_keys" (
    "customer_id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "status" "IdempotencyStatus" NOT NULL DEFAULT 'PROCESSING',
    "response_payload" JSONB,
    "payment_id" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("customer_id", "idempotency_key"),
    CONSTRAINT "idempotency_keys_request_hash_check" CHECK (length("request_hash") > 0),
    CONSTRAINT "idempotency_keys_customer_id_fkey"
        FOREIGN KEY ("customer_id") REFERENCES "users"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "idempotency_keys_expires_at_idx" ON "idempotency_keys"("expires_at");

CREATE TABLE "refund_requests" (
    "id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "requested_by" TEXT NOT NULL,
    "reviewed_by" TEXT,
    "refund_amount" DECIMAL(18,4) NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'REQUESTED',
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "refund_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "refund_requests_payment_id_key" UNIQUE ("payment_id"),
    CONSTRAINT "refund_requests_amount_check" CHECK ("refund_amount" > 0),
    CONSTRAINT "refund_requests_reason_check" CHECK (length(trim("reason")) > 0),
    CONSTRAINT "refund_requests_payment_id_fkey"
        FOREIGN KEY ("payment_id") REFERENCES "payments"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "refund_requests_requested_by_fkey"
        FOREIGN KEY ("requested_by") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "refund_requests_reviewed_by_fkey"
        FOREIGN KEY ("reviewed_by") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "refund_requests_status_created_at_idx"
    ON "refund_requests"("status", "created_at");

-- Shared audit/outbox
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "actor_role" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target_entity" TEXT NOT NULL,
    "reference_id" TEXT NOT NULL,
    "old_value" JSONB,
    "new_value" JSONB,
    "reason" TEXT NOT NULL,
    "payload_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "audit_logs_action_check" CHECK (length(trim("action")) > 0),
    CONSTRAINT "audit_logs_reason_check" CHECK (length(trim("reason")) > 0),
    CONSTRAINT "audit_logs_payload_hash_check" CHECK (length("payload_hash") > 0)
);

CREATE INDEX "audit_logs_target_entity_reference_id_idx"
    ON "audit_logs"("target_entity", "reference_id");
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PUBLISHED', 'FAILED');

CREATE TABLE "outbox_events" (
    "id" TEXT NOT NULL,
    "aggregate_type" TEXT NOT NULL,
    "aggregate_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "outbox_events_attempts_check" CHECK ("attempts" >= 0)
);

CREATE INDEX "outbox_events_status_available_at_idx"
    ON "outbox_events"("status", "available_at");
CREATE INDEX "outbox_events_aggregate_type_aggregate_id_idx"
    ON "outbox_events"("aggregate_type", "aggregate_id");

CREATE TYPE "NotificationChannel" AS ENUM ('SMS', 'PUSH', 'EMAIL');
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'UNDELIVERED');

CREATE TABLE "notification_logs" (
    "id" TEXT NOT NULL,
    "payment_id" TEXT,
    "channel" "NotificationChannel" NOT NULL,
    "recipient" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_logs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "notification_logs_attempts_check" CHECK ("attempts" >= 0),
    CONSTRAINT "notification_logs_payment_id_fkey"
        FOREIGN KEY ("payment_id") REFERENCES "payments"("id")
        ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "notification_logs_status_created_at_idx"
    ON "notification_logs"("status", "created_at");
CREATE INDEX "notification_logs_payment_id_channel_idx"
    ON "notification_logs"("payment_id", "channel");

CREATE TYPE "RetryStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'EXHAUSTED');

CREATE TABLE "retry_attempts" (
    "id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "attempt_no" INTEGER NOT NULL,
    "scheduled_at" TIMESTAMP(3) NOT NULL,
    "performed_at" TIMESTAMP(3),
    "status" "RetryStatus" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "retry_attempts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "retry_attempts_payment_attempt_key" UNIQUE ("payment_id", "attempt_no"),
    CONSTRAINT "retry_attempts_attempt_no_check" CHECK ("attempt_no" BETWEEN 1 AND 3),
    CONSTRAINT "retry_attempts_payment_id_fkey"
        FOREIGN KEY ("payment_id") REFERENCES "payments"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "retry_attempts_status_scheduled_at_idx"
    ON "retry_attempts"("status", "scheduled_at");

CREATE TABLE "biller_callback_events" (
    "id" TEXT NOT NULL,
    "biller_code" TEXT NOT NULL,
    "callback_key" TEXT NOT NULL,
    "payload_hash" TEXT NOT NULL,
    "payment_id" TEXT,
    "outcome" TEXT NOT NULL,
    "processed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biller_callback_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "biller_callback_events_key_key" UNIQUE ("callback_key"),
    CONSTRAINT "biller_callback_events_payload_hash_check" CHECK (length("payload_hash") > 0)
);

CREATE INDEX "biller_callback_events_biller_code_processed_at_idx"
    ON "biller_callback_events"("biller_code", "processed_at");
CREATE INDEX "biller_callback_events_payment_id_idx"
    ON "biller_callback_events"("payment_id");

-- Reconciliation
CREATE TYPE "SettlementFileStatus" AS ENUM ('UPLOADED', 'PROCESSING', 'COMPLETED', 'FAILED');
CREATE TYPE "SettlementMatchStatus" AS ENUM (
    'MATCHED',
    'PAYLINK_ONLY',
    'BILLER_ONLY',
    'AMOUNT_MISMATCH',
    'STATUS_MISMATCH'
);

CREATE TABLE "settlement_files" (
    "id" TEXT NOT NULL,
    "biller_code" TEXT NOT NULL,
    "settlement_date" DATE NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_hash" TEXT NOT NULL,
    "status" "SettlementFileStatus" NOT NULL DEFAULT 'UPLOADED',
    "total_records" INTEGER NOT NULL DEFAULT 0,
    "uploaded_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "settlement_files_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "settlement_files_hash_key"
        UNIQUE ("biller_code", "settlement_date", "file_hash"),
    CONSTRAINT "settlement_files_total_records_check" CHECK ("total_records" >= 0),
    CONSTRAINT "settlement_files_file_name_check" CHECK (length(trim("file_name")) > 0),
    CONSTRAINT "settlement_files_file_hash_check" CHECK (length("file_hash") > 0)
);

CREATE INDEX "settlement_files_biller_code_settlement_date_idx"
    ON "settlement_files"("biller_code", "settlement_date");
CREATE INDEX "settlement_files_status_created_at_idx"
    ON "settlement_files"("status", "created_at");

CREATE TABLE "settlement_records" (
    "id" TEXT NOT NULL,
    "settlement_file_id" TEXT NOT NULL,
    "biller_reference" TEXT NOT NULL,
    "external_payment_id" TEXT,
    "amount" DECIMAL(18,4) NOT NULL,
    "biller_status" TEXT NOT NULL,
    "paylink_payment_id" TEXT,
    "match_status" "SettlementMatchStatus" NOT NULL,
    "resolution_notes" TEXT,
    "reconciled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_records_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "settlement_records_amount_check" CHECK ("amount" >= 0),
    CONSTRAINT "settlement_records_file_reference_key"
        UNIQUE ("settlement_file_id", "biller_reference"),
    CONSTRAINT "settlement_records_settlement_file_id_fkey"
        FOREIGN KEY ("settlement_file_id") REFERENCES "settlement_files"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "settlement_records_paylink_payment_id_idx"
    ON "settlement_records"("paylink_payment_id");
CREATE INDEX "settlement_records_match_status_reconciled_at_idx"
    ON "settlement_records"("match_status", "reconciled_at");

-- Balances are derived, never stored.
CREATE VIEW "wallet_balances" AS
SELECT
    w.id AS wallet_id,
    w.user_id,
    w.currency,
    COALESCE(SUM(
        CASE
            WHEN le.account_type = 'CUSTOMER_AVAILABLE'
                AND le.direction = 'CREDIT' THEN le.amount
            WHEN le.account_type = 'CUSTOMER_AVAILABLE'
                AND le.direction = 'DEBIT' THEN -le.amount
            ELSE 0
        END
    ), 0) AS available_balance,
    COALESCE(SUM(
        CASE
            WHEN le.account_type = 'CUSTOMER_HELD'
                AND le.direction = 'CREDIT' THEN le.amount
            WHEN le.account_type = 'CUSTOMER_HELD'
                AND le.direction = 'DEBIT' THEN -le.amount
            ELSE 0
        END
    ), 0) AS held_balance
FROM "wallets" w
LEFT JOIN "ledger_entries" le ON le.wallet_id = w.id
GROUP BY w.id, w.user_id, w.currency;

-- Deferrable balanced-journal invariant.
CREATE OR REPLACE FUNCTION "check_ledger_transaction_balance"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    debit_total NUMERIC(18,4);
    credit_total NUMERIC(18,4);
    transaction_id TEXT;
BEGIN
    IF TG_TABLE_NAME = 'ledger_entries' THEN
        IF TG_OP = 'DELETE' THEN
            transaction_id := OLD."transaction_id";
        ELSE
            transaction_id := NEW."transaction_id";
        END IF;
    ELSE
        IF TG_OP = 'DELETE' THEN
            transaction_id := OLD."id";
        ELSE
            transaction_id := NEW."id";
        END IF;
    END IF;

    SELECT COALESCE(SUM(CASE WHEN "direction" = 'DEBIT' THEN "amount" ELSE 0 END), 0),
           COALESCE(SUM(CASE WHEN "direction" = 'CREDIT' THEN "amount" ELSE 0 END), 0)
    INTO debit_total, credit_total
    FROM "ledger_entries"
    WHERE "transaction_id" = transaction_id;

    IF debit_total <> credit_total THEN
        RAISE EXCEPTION 'Ledger transaction % is not balanced', transaction_id;
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "ledger_transactions_balance_trigger"
AFTER INSERT OR UPDATE OR DELETE ON "ledger_transactions"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "check_ledger_transaction_balance"();

CREATE CONSTRAINT TRIGGER "ledger_entries_balance_trigger"
AFTER INSERT OR UPDATE OR DELETE ON "ledger_entries"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "check_ledger_transaction_balance"();

CREATE OR REPLACE FUNCTION "prevent_financial_record_mutation"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Financial and audit records are append-only';
END;
$$;

CREATE TRIGGER "ledger_transactions_immutable"
BEFORE UPDATE OR DELETE ON "ledger_transactions"
FOR EACH ROW EXECUTE FUNCTION "prevent_financial_record_mutation"();

CREATE TRIGGER "ledger_entries_immutable"
BEFORE UPDATE OR DELETE ON "ledger_entries"
FOR EACH ROW EXECUTE FUNCTION "prevent_financial_record_mutation"();

CREATE TRIGGER "audit_logs_immutable"
BEFORE UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW EXECUTE FUNCTION "prevent_financial_record_mutation"();

CREATE TRIGGER "payment_state_history_immutable"
BEFORE UPDATE OR DELETE ON "payment_state_history"
FOR EACH ROW EXECUTE FUNCTION "prevent_financial_record_mutation"();

CREATE OR REPLACE FUNCTION "check_wallet_ledger_balances"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    wallet_id TEXT;
    available_balance NUMERIC(18,4);
    held_balance NUMERIC(18,4);
BEGIN
    IF TG_OP = 'DELETE' THEN
        wallet_id := OLD."wallet_id";
    ELSE
        wallet_id := NEW."wallet_id";
    END IF;

    IF wallet_id IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT COALESCE(SUM(
        CASE
            WHEN "account_type" = 'CUSTOMER_AVAILABLE' AND "direction" = 'CREDIT' THEN "amount"
            WHEN "account_type" = 'CUSTOMER_AVAILABLE' AND "direction" = 'DEBIT' THEN -"amount"
            ELSE 0
        END
    ), 0)
    INTO available_balance
    FROM "ledger_entries"
    WHERE "wallet_id" = wallet_id;

    SELECT COALESCE(SUM(
        CASE
            WHEN "account_type" = 'CUSTOMER_HELD' AND "direction" = 'CREDIT' THEN "amount"
            WHEN "account_type" = 'CUSTOMER_HELD' AND "direction" = 'DEBIT' THEN -"amount"
            ELSE 0
        END
    ), 0)
    INTO held_balance
    FROM "ledger_entries"
    WHERE "wallet_id" = wallet_id;

    IF available_balance < 0 THEN
        RAISE EXCEPTION 'Available wallet balance cannot be negative: %', available_balance;
    END IF;
    IF held_balance < 0 THEN
        RAISE EXCEPTION 'Held wallet balance cannot be negative: %', held_balance;
    END IF;

    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "ledger_entries_wallet_balance_trigger"
AFTER INSERT OR UPDATE OR DELETE ON "ledger_entries"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "check_wallet_ledger_balances"();

CREATE OR REPLACE FUNCTION "enforce_payment_state_transition"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW."state" = OLD."state" THEN
        RETURN NEW;
    END IF;

    IF (OLD."state" = 'INITIATED' AND NEW."state" IN ('FUNDS_HELD', 'REJECTED'))
       OR (OLD."state" = 'FUNDS_HELD' AND NEW."state" = 'SENT_TO_BILLER')
       OR (OLD."state" = 'SENT_TO_BILLER' AND NEW."state" IN ('COMPLETED', 'FAILED', 'UNKNOWN'))
       OR (OLD."state" = 'UNKNOWN' AND NEW."state" IN ('COMPLETED', 'FAILED'))
       OR (OLD."state" = 'FAILED' AND NEW."state" = 'REFUNDED') THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Invalid payment state transition: % -> %', OLD."state", NEW."state";
END;
$$;

CREATE TRIGGER "payments_state_transition"
BEFORE UPDATE OF "state" ON "payments"
FOR EACH ROW EXECUTE FUNCTION "enforce_payment_state_transition"();
