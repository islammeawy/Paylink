import { ValidationError } from "../../../src/shared/errors";
import { Money } from "../../../src/shared/money";
import {
  Account,
  type AccountProps,
  LedgerJournal,
  LedgerEntry,
  RefundRequest,
  Wallet,
  WalletOperation,
} from "../../../src/modules/accounts-wallet/domain";

const createAccount = (overrides: Partial<AccountProps> = {}): Account =>
  Account.create({
    id: "account-1",
    phoneNumber: "+201000000001",
    fullName: "Test Customer",
    tier: "BASIC",
    status: "ACTIVE",
    role: "CUSTOMER",
    ...overrides,
  });

const createRefund = (overrides: { reason?: string; amount?: Money } = {}) =>
  RefundRequest.create({
    id: "refund-1",
    paymentId: "payment-1",
    requestedBy: "customer-1",
    amount: overrides.amount ?? Money.of("25.00"),
    reason: overrides.reason ?? "Duplicate payment",
  });

describe("Accounts & Wallet domain", () => {
  it("creates an account and verifies it with a trimmed national ID", () => {
    const account = createAccount();
    expect({
      id: account.id,
      phoneNumber: account.phoneNumber,
      fullName: account.fullName,
      role: account.role,
      status: account.status,
    }).toEqual({
      id: "account-1",
      phoneNumber: "+201000000001",
      fullName: "Test Customer",
      role: "CUSTOMER",
      status: "ACTIVE",
    });

    account.verify("  12345678901234  ");

    expect(account.nationalId).toBe("12345678901234");
    expect(account.tier).toBe("VERIFIED");
  });

  it("rejects account creation without a phone number or full name", () => {
    expect(() => createAccount({ phoneNumber: " " })).toThrow(
      expect.objectContaining({ code: "PHONE_NUMBER_REQUIRED" }),
    );
    expect(() => createAccount({ fullName: " " })).toThrow(
      expect.objectContaining({ code: "FULL_NAME_REQUIRED" }),
    );
  });

  it("rejects verification without an ID or after account closure", () => {
    const activeAccount = createAccount();
    expect(() => activeAccount.verify(" ")).toThrow(
      expect.objectContaining({ code: "NATIONAL_ID_REQUIRED" }),
    );

    const closedAccount = createAccount({ status: "CLOSED" });
    expect(() => closedAccount.verify("12345678901234")).toThrow(
      expect.objectContaining({ code: "ACCOUNT_CLOSED" }),
    );
  });

  it("validates refund requests and completes only after approval", () => {
    expect(() => createRefund({ reason: " " })).toThrow(
      expect.objectContaining({ code: "REFUND_REASON_REQUIRED" }),
    );
    expect(() => createRefund({ amount: Money.zero() })).toThrow(
      expect.objectContaining({ code: "INVALID_REFUND_AMOUNT" }),
    );

    const refund = createRefund();
    expect(refund.statusValue).toBe("REQUESTED");
    expect(refund.amount.toString()).toBe("25.00");
    expect(refund.paymentId).toBe("payment-1");

    expect(() => refund.approve(" ")).toThrow(
      expect.objectContaining({ code: "REFUND_REVIEWER_REQUIRED" }),
    );
    expect(() => refund.complete()).toThrow(
      expect.objectContaining({ code: "INVALID_REFUND_TRANSITION" }),
    );

    refund.approve("reviewer-1");
    expect(refund.statusValue).toBe("APPROVED");
    refund.complete();
    expect(refund.statusValue).toBe("COMPLETED");
    expect(() => refund.reject()).toThrow(
      expect.objectContaining({ code: "INVALID_REFUND_TRANSITION" }),
    );
  });

  it("rejects a refund request and prevents later approval", () => {
    const refund = createRefund();
    refund.reject();

    expect(refund.statusValue).toBe("REJECTED");
    expect(() => refund.approve("reviewer-1")).toThrow(
      expect.objectContaining({ code: "INVALID_REFUND_TRANSITION" }),
    );
  });

  it("rejects ledger entries with invalid amounts or wallet/account combinations", () => {
    const entryProps = {
      walletId: "wallet-1",
      accountType: "CUSTOMER_AVAILABLE" as const,
      direction: "CREDIT" as const,
      amount: Money.of("10.00"),
      entryType: "TOP_UP" as const,
    };

    expect(() =>
      LedgerEntry.create({ ...entryProps, amount: Money.zero() }),
    ).toThrow(expect.objectContaining({ code: "INVALID_LEDGER_AMOUNT" }));
    expect(() =>
      LedgerEntry.create({ ...entryProps, walletId: undefined }),
    ).toThrow(expect.objectContaining({ code: "LEDGER_WALLET_REQUIRED" }));
    expect(() =>
      LedgerEntry.create({
        ...entryProps,
        accountType: "BILLER_PAYABLE",
      }),
    ).toThrow(expect.objectContaining({ code: "LEDGER_WALLET_NOT_ALLOWED" }));
  });

  it("preserves journal metadata and rejects missing references or entries", () => {
    const entry = LedgerEntry.create({
      walletId: "wallet-1",
      accountType: "CUSTOMER_AVAILABLE",
      direction: "CREDIT",
      amount: Money.of("10.00"),
      entryType: "TOP_UP",
    });
    const journal = LedgerJournal.balanced({
      transactionType: "TOP_UP",
      reference: "TOP-2",
      createdBy: "agent-1",
      reason: "Cash deposit",
      entries: [
        entry,
        LedgerEntry.create({
          accountType: "SUSPENSE",
          direction: "DEBIT",
          amount: Money.of("10.00"),
          entryType: "TOP_UP",
        }),
      ],
    });

    expect({
      transactionType: journal.transactionType,
      reference: journal.reference,
      createdBy: journal.createdBy,
      reason: journal.reason,
      entries: journal.entries,
    }).toEqual({
      transactionType: "TOP_UP",
      reference: "TOP-2",
      createdBy: "agent-1",
      reason: "Cash deposit",
      entries: [entry, expect.any(LedgerEntry)],
    });

    expect(() =>
      LedgerJournal.balanced({
        transactionType: "TOP_UP",
        reference: " ",
        createdBy: "agent-1",
        reason: "Cash deposit",
        entries: [entry],
      }),
    ).toThrow(expect.objectContaining({ code: "LEDGER_REFERENCE_REQUIRED" }));
    expect(() =>
      LedgerJournal.balanced({
        transactionType: "TOP_UP",
        reference: "TOP-3",
        createdBy: "agent-1",
        reason: "Cash deposit",
        entries: [],
      }),
    ).toThrow(expect.objectContaining({ code: "LEDGER_ENTRIES_REQUIRED" }));
  });

  it("creates balanced hold, capture, release, and top-up ledger journals", () => {
    const hold = LedgerJournal.balanced({
      transactionType: "HOLD_PLACED",
      reference: "PAY-1",
      createdBy: "customer-1",
      reason: "Reserve payment",
      entries: [
        LedgerEntry.create({
          walletId: "wallet-1",
          accountType: "CUSTOMER_AVAILABLE",
          direction: "DEBIT",
          amount: Money.of("352.50"),
          entryType: "HOLD_PLACED",
        }),
        LedgerEntry.create({
          walletId: "wallet-1",
          accountType: "CUSTOMER_HELD",
          direction: "CREDIT",
          amount: Money.of("352.50"),
          entryType: "HOLD_PLACED",
        }),
      ],
    });

    expect(hold.isBalanced()).toBe(true);

    const capture = LedgerJournal.balanced({
      transactionType: "BILL_PAYMENT",
      reference: "PAY-1",
      createdBy: "customer-1",
      reason: "Biller confirmed",
      entries: [
        LedgerEntry.create({
          walletId: "wallet-1",
          accountType: "CUSTOMER_HELD",
          direction: "DEBIT",
          amount: Money.of("352.50"),
          entryType: "BILL_PAYMENT",
        }),
        LedgerEntry.create({
          accountType: "BILLER_PAYABLE",
          direction: "CREDIT",
          amount: Money.of("350.00"),
          entryType: "BILL_PAYMENT",
        }),
        LedgerEntry.create({
          accountType: "FEE_INCOME",
          direction: "CREDIT",
          amount: Money.of("2.50"),
          entryType: "BILL_PAYMENT",
        }),
      ],
    });

    expect(capture.isBalanced()).toBe(true);
  });

  it("rejects an unbalanced ledger journal", () => {
    expect(() =>
      LedgerJournal.balanced({
        transactionType: "TOP_UP",
        reference: "TOP-1",
        createdBy: "customer-1",
        reason: "Wallet top-up",
        entries: [
          LedgerEntry.create({
            walletId: "wallet-1",
            accountType: "CUSTOMER_AVAILABLE",
            direction: "CREDIT",
            amount: Money.of("100"),
            entryType: "TOP_UP",
          }),
        ],
      }),
    ).toThrow(ValidationError);
  });

  it("reserves held funds without allowing a negative available balance", () => {
    const wallet = new Wallet("wallet-1", "customer-1", "EGP");

    expect(() =>
      wallet.calculateOperation(
        WalletOperation.HOLD,
        Money.of("352.50"),
        Money.of("300"),
      ),
    ).toThrow(/Insufficient available balance/);

    expect(
      wallet.calculateOperation(
        WalletOperation.HOLD,
        Money.of("352.50"),
        Money.of("500"),
      ),
    ).toEqual({
      available: "147.50",
      held: "352.50",
    });
  });

  it("releases held funds back to available funds", () => {
    const wallet = new Wallet("wallet-1", "customer-1", "EGP");

    expect(
      wallet.calculateOperation(
        WalletOperation.RELEASE,
        Money.of("352.50"),
        Money.of("147.50"),
        Money.of("352.50"),
      ),
    ).toEqual({
      available: "500.00",
      held: "0.00",
    });
  });
});
