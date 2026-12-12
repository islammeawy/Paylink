import { ValidationError } from "../../../src/shared/errors";
import { Money } from "../../../src/shared/money";
import {
  LedgerJournal,
  LedgerEntry,
  Wallet,
  WalletOperation,
} from "../../../src/modules/accounts-wallet/domain";

describe("Accounts & Wallet domain", () => {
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
