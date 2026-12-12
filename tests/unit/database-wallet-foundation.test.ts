import fs from "node:fs";
import path from "node:path";

describe("wallet and financial database foundation", () => {
  const repositoryRoot = path.resolve(__dirname, "../..");
  const schema = fs.readFileSync(
    path.join(repositoryRoot, "src/infrastructure/database/prisma/schema.prisma"),
    "utf8",
  );
  const migration = fs.readFileSync(
    path.join(
      repositoryRoot,
      "src/infrastructure/database/prisma/migrations",
      "20261212160000_wallet_financial_integrity_foundation",
      "migration.sql",
    ),
    "utf8",
  );

  it("defines owned wallet, ledger, payment, reconciliation, and audit models", () => {
    for (const model of [
      "model User",
      "model Wallet",
      "model LedgerTransaction",
      "model LedgerEntry",
      "model Payment",
      "model IdempotencyKey",
      "model RefundRequest",
      "model SettlementFile",
      "model SettlementRecord",
      "model AuditLog",
      "model NotificationLog",
      "model RetryAttempt",
      "model BillerCallbackEvent",
    ]) {
      expect(schema).toContain(model);
    }
  });
 
  it("stores all money as decimal(18,4) and does not store mutable wallet balances", () => {
    expect(schema).toMatch(/model BillInquiry[\s\S]*Decimal\s+@db\.Decimal\(18, 4\)/);
    expect(schema).toMatch(/model LedgerEntry[\s\S]*amount\s+Decimal\s+@db\.Decimal\(18, 4\)/);
    expect(schema).toMatch(/model Payment[\s\S]*totalAmount\s+Decimal[\s\S]*@db\.Decimal\(18, 4\)/);
    expect(schema).not.toMatch(/model Wallet[\s\S]*availableBalance/);
    expect(schema).not.toMatch(/model Wallet[\s\S]*heldBalance/);
  });

  it("declares the eight canonical payment states", () => {
    expect(schema).toContain("enum PaymentState");
    for (const state of [
      "INITIATED",
      "FUNDS_HELD",
      "REJECTED",
      "SENT_TO_BILLER",
      "COMPLETED",
      "FAILED",
      "UNKNOWN",
      "REFUNDED",
    ]) {
      expect(schema).toMatch(new RegExp(`\\b${state}\\b`));
    }
  });

  it("uses database views and triggers for derived balances and append-only integrity", () => {
    expect(migration).toContain('CREATE VIEW "wallet_balances"');
    expect(migration).toContain("check_ledger_transaction_balance");
    expect(migration).toContain("prevent_financial_record_mutation");
    expect(migration).toContain("enforce_payment_state_transition");
    expect(migration).toContain("ledger_entries_immutable");
    expect(migration).toContain("payment_state_history_immutable");
    expect(migration).toContain("check_wallet_ledger_balances");
  });

  it("uses a composite customer/idempotency identity", () => {
    expect(schema).toContain("@@id([customerId, idempotencyKey])");
    expect(migration).toContain(
      'CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("customer_id", "idempotency_key")',
    );
  });
});
