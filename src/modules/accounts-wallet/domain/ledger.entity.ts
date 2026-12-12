import { ValidationError } from "../../../shared/errors";
import { Money } from "../../../shared/money";

export type LedgerDirection = "DEBIT" | "CREDIT";
export type LedgerAccountType =
  | "CUSTOMER_AVAILABLE"
  | "CUSTOMER_HELD"
  | "BILLER_PAYABLE"
  | "FEE_INCOME"
  | "AGENT_WALLET"
  | "SUSPENSE";
export type LedgerEntryType =
  | "TOP_UP"
  | "HOLD_PLACED"
  | "HOLD_CAPTURED"
  | "HOLD_RELEASED"
  | "BILL_PAYMENT"
  | "AGENT_COMMISSION"
  | "REFUND"
  | "ADJUSTMENT";

export interface LedgerEntryProps {
  walletId?: string;
  accountType: LedgerAccountType;
  direction: LedgerDirection;
  amount: Money;
  entryType: LedgerEntryType;
}

export class LedgerEntry {
  private constructor(private readonly props: LedgerEntryProps) {}

  static create(props: LedgerEntryProps): LedgerEntry {
    if (!props.amount.isPositive()) {
      throw new ValidationError(
        "Ledger entry amount must be positive",
        "INVALID_LEDGER_AMOUNT",
        { amount: props.amount.toString() },
      );
    }

    const walletAccount =
      props.accountType === "CUSTOMER_AVAILABLE" ||
      props.accountType === "CUSTOMER_HELD" ||
      props.accountType === "AGENT_WALLET";

    if (walletAccount && !props.walletId) {
      throw new ValidationError(
        "Wallet account entries require a wallet ID",
        "LEDGER_WALLET_REQUIRED",
        { accountType: props.accountType },
      );
    }

    if (!walletAccount && props.walletId) {
      throw new ValidationError(
        "Non-wallet account entries cannot include a wallet ID",
        "LEDGER_WALLET_NOT_ALLOWED",
        { accountType: props.accountType },
      );
    }

    return new LedgerEntry(props);
  }

  get walletId(): string | undefined {
    return this.props.walletId;
  }

  get accountType(): LedgerAccountType {
    return this.props.accountType;
  }

  get direction(): LedgerDirection {
    return this.props.direction;
  }

  get amount(): Money {
    return this.props.amount;
  }

  get entryType(): LedgerEntryType {
    return this.props.entryType;
  }
}

export interface LedgerJournalProps {
  transactionType: LedgerEntryType;
  reference: string;
  createdBy: string;
  reason: string;
  entries: LedgerEntry[];
}

export class LedgerJournal {
  private constructor(private readonly props: LedgerJournalProps) {}

  static balanced(props: LedgerJournalProps): LedgerJournal {
    if (!props.reference.trim()) {
      throw new ValidationError("Ledger reference is required", "LEDGER_REFERENCE_REQUIRED");
    }
    if (!props.entries.length) {
      throw new ValidationError("A ledger journal requires entries", "LEDGER_ENTRIES_REQUIRED");
    }

    const journal = new LedgerJournal(props);
    if (!journal.isBalanced()) {
      throw new ValidationError(
        "Ledger journal debits and credits must balance",
        "UNBALANCED_LEDGER",
        { reference: props.reference },
      );
    }
    return journal;
  }

  isBalanced(): boolean {
    const totals = this.props.entries.reduce(
      (acc, entry) => ({
        debit: acc.debit.add(
          entry.direction === "DEBIT" ? entry.amount : Money.zero(),
        ),
        credit: acc.credit.add(
          entry.direction === "CREDIT" ? entry.amount : Money.zero(),
        ),
      }),
      { debit: Money.zero(), credit: Money.zero() },
    );

    return totals.debit.equals(totals.credit);
  }

  get transactionType(): LedgerEntryType {
    return this.props.transactionType;
  }

  get reference(): string {
    return this.props.reference;
  }

  get createdBy(): string {
    return this.props.createdBy;
  }

  get reason(): string {
    return this.props.reason;
  }

  get entries(): readonly LedgerEntry[] {
    return this.props.entries;
  }
}
