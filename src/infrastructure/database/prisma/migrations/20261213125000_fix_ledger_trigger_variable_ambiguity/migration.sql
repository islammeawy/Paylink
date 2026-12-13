CREATE OR REPLACE FUNCTION "check_ledger_transaction_balance"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    debit_total NUMERIC(18,4);
    credit_total NUMERIC(18,4);
    v_transaction_id TEXT;
BEGIN
    IF TG_TABLE_NAME = 'ledger_entries' THEN
        IF TG_OP = 'DELETE' THEN
            v_transaction_id := OLD."transaction_id";
        ELSE
            v_transaction_id := NEW."transaction_id";
        END IF;
    ELSE
        IF TG_OP = 'DELETE' THEN
            v_transaction_id := OLD."id";
        ELSE
            v_transaction_id := NEW."id";
        END IF;
    END IF;

    SELECT COALESCE(SUM(CASE WHEN le."direction" = 'DEBIT' THEN le."amount" ELSE 0 END), 0),
           COALESCE(SUM(CASE WHEN le."direction" = 'CREDIT' THEN le."amount" ELSE 0 END), 0)
    INTO debit_total, credit_total
    FROM "ledger_entries" AS le
    WHERE le."transaction_id" = v_transaction_id;

    IF debit_total <> credit_total THEN
        RAISE EXCEPTION 'Ledger transaction % is not balanced', v_transaction_id;
    END IF;
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION "check_wallet_ledger_balances"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_wallet_id TEXT;
    available_balance NUMERIC(18,4);
    held_balance NUMERIC(18,4);
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_wallet_id := OLD."wallet_id";
    ELSE
        v_wallet_id := NEW."wallet_id";
    END IF;

    IF v_wallet_id IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT COALESCE(SUM(
        CASE
            WHEN le."account_type" = 'CUSTOMER_AVAILABLE' AND le."direction" = 'CREDIT' THEN le."amount"
            WHEN le."account_type" = 'CUSTOMER_AVAILABLE' AND le."direction" = 'DEBIT' THEN -le."amount"
            ELSE 0
        END
    ), 0)
    INTO available_balance
    FROM "ledger_entries" AS le
    WHERE le."wallet_id" = v_wallet_id;

    SELECT COALESCE(SUM(
        CASE
            WHEN le."account_type" = 'CUSTOMER_HELD' AND le."direction" = 'CREDIT' THEN le."amount"
            WHEN le."account_type" = 'CUSTOMER_HELD' AND le."direction" = 'DEBIT' THEN -le."amount"
            ELSE 0
        END
    ), 0)
    INTO held_balance
    FROM "ledger_entries" AS le
    WHERE le."wallet_id" = v_wallet_id;

    IF available_balance < 0 THEN
        RAISE EXCEPTION 'Available wallet balance cannot be negative: %', available_balance;
    END IF;
    IF held_balance < 0 THEN
        RAISE EXCEPTION 'Held wallet balance cannot be negative: %', held_balance;
    END IF;

    RETURN NULL;
END;
$$;
