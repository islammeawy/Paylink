import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { ConflictError, NotFoundError, ValidationError } from "../../../shared/errors";
import { Money } from "../../../shared/money";
import {
  Account,
  LedgerEntry,
  LedgerJournal,
  RefundRequest,
  Wallet,
  WalletOperation,
} from "../domain";
import {
  WALLET_REPOSITORY,
  type WalletRepositoryPort,
} from "./wallet.repository.port";
import type {
  AccountDto,
  CaptureFundsCommand,
  HoldFundsCommand,
  LedgerHistoryDto,
  RefundDecisionCommand,
  RefundRequestCommand,
  RefundRequestDto,
  RegisterAccountCommand,
  ReleaseFundsCommand,
  TopUpCommand,
  WalletActorContext,
  WalletBalanceDto,
  WalletOperationResultDto,
  WalletService,
} from "./wallet.port";

@Injectable()
export class WalletServiceImpl implements WalletService {
  constructor(
    @Inject(WALLET_REPOSITORY)
    private readonly repository: WalletRepositoryPort,
  ) {}

  async register(command: RegisterAccountCommand): Promise<AccountDto> {
    const phoneNumber = command.phoneNumber.trim();
    const fullName = command.fullName.trim();

    Account.create({
      id: randomUUID(),
      phoneNumber,
      fullName,
      nationalId: command.nationalId,
      tier: "BASIC",
      status: "ACTIVE",
      role: command.role ?? "CUSTOMER",
    });

    const existing = await this.repository.findAccountByPhone(phoneNumber);
    if (existing) {
      throw new ConflictError(
        "Mobile number already registered",
        "MOBILE_NUMBER_ALREADY_REGISTERED",
        { phoneNumber },
      );
    }

    return this.repository.registerAccount({
      phoneNumber,
      fullName,
      nationalId: command.nationalId?.trim() || undefined,
      role: command.role ?? "CUSTOMER",
    });
  }

  async verify(accountId: string, nationalId: string): Promise<AccountDto> {
    const account = await this.requireAccount(accountId);
    const entity = Account.create({
      id: account.id,
      phoneNumber: account.phoneNumber,
      fullName: account.fullName,
      nationalId: account.nationalId,
      tier: account.tier,
      status: account.status,
      role: account.role,
    });
    entity.verify(nationalId);
    return this.repository.verifyAccount(accountId, entity.nationalId!);
  }

  async findAccount(accountId: string): Promise<AccountDto> {
    return this.requireAccount(accountId);
  }

  async searchAccounts(query: string): Promise<AccountDto[]> {
    if (!query.trim()) {
      throw new ValidationError("Search query is required", "ACCOUNT_SEARCH_REQUIRED");
    }
    return this.repository.searchAccounts(query.trim());
  }

  async getBalance(walletId: string): Promise<WalletBalanceDto> {
    return this.requireWalletBalance(walletId);
  }

  async getHistory(walletId: string): Promise<LedgerHistoryDto[]> {
    await this.requireWalletBalance(walletId);
    return this.repository.getHistory(walletId);
  }

  async topUp(
    command: TopUpCommand,
    actor: WalletActorContext,
  ): Promise<WalletOperationResultDto> {
    const amount = this.requireMoney(command.amount);
    const balance = await this.requireWalletBalance(command.walletId);
    const wallet = new Wallet(command.walletId, balance.userId);
    wallet.calculateOperation(WalletOperation.TOP_UP, amount, Money.of(balance.availableBalance));

    const journal = LedgerJournal.balanced({
      transactionType: "TOP_UP",
      reference: command.reference,
      createdBy: actor.actorId,
      reason: actor.reason ?? `Wallet top-up via ${command.source}`,
      entries: [
        LedgerEntry.create({
          accountType: "SUSPENSE",
          direction: "DEBIT",
          amount,
          entryType: "TOP_UP",
        }),
        LedgerEntry.create({
          walletId: command.walletId,
          accountType: "CUSTOMER_AVAILABLE",
          direction: "CREDIT",
          amount,
          entryType: "TOP_UP",
        }),
      ],
    });

    return this.repository.topUp(
      command.walletId,
      journal,
      actor.actorId,
      actor.actorRole,
    );
  }

  async hold(
    command: HoldFundsCommand,
    actor: WalletActorContext,
  ): Promise<WalletOperationResultDto> {
    const amount = this.requireMoney(command.amount);
    const balance = await this.requireWalletBalance(command.walletId);
    const wallet = new Wallet(command.walletId, balance.userId);
    wallet.calculateOperation(
      WalletOperation.HOLD,
      amount,
      Money.of(balance.availableBalance),
      Money.of(balance.heldBalance),
    );

    const journal = LedgerJournal.balanced({
      transactionType: "HOLD_PLACED",
      reference: command.paymentId,
      createdBy: actor.actorId,
      reason: actor.reason ?? "Reserve payment funds",
      entries: [
        LedgerEntry.create({
          walletId: command.walletId,
          accountType: "CUSTOMER_AVAILABLE",
          direction: "DEBIT",
          amount,
          entryType: "HOLD_PLACED",
        }),
        LedgerEntry.create({
          walletId: command.walletId,
          accountType: "CUSTOMER_HELD",
          direction: "CREDIT",
          amount,
          entryType: "HOLD_PLACED",
        }),
      ],
    });

    return this.repository.hold(
      command.walletId,
      journal,
      actor.actorId,
      actor.actorRole,
    );
  }

  async capture(
    command: CaptureFundsCommand,
    actor: WalletActorContext,
  ): Promise<WalletOperationResultDto> {
    const total = this.requireMoney(command.totalAmount);
    const billAmount = this.requireMoney(command.billAmount);
    const feeAmount = this.requireNonNegativeMoney(command.feeAmount);
    const commissionAmount = command.commissionAmount
      ? this.requireNonNegativeMoney(command.commissionAmount)
      : undefined;

    if (!total.equals(billAmount.add(feeAmount))) {
      throw new ValidationError(
        "Capture total must equal bill amount plus fee",
        "INVALID_CAPTURE_TOTAL",
      );
    }
    if (commissionAmount && commissionAmount.greaterThan(feeAmount)) {
      throw new ValidationError(
        "Agent commission cannot exceed service fee",
        "INVALID_AGENT_COMMISSION",
      );
    }
    if (commissionAmount && !commissionAmount.isZero() && !command.agentWalletId) {
      throw new ValidationError(
        "Agent wallet is required for commission",
        "AGENT_WALLET_REQUIRED",
      );
    }

    const balance = await this.requireWalletBalance(command.walletId);
    const wallet = new Wallet(command.walletId, balance.userId);
    wallet.calculateOperation(
      WalletOperation.CAPTURE,
      total,
      Money.of(balance.availableBalance),
      Money.of(balance.heldBalance),
    );

    const entries = [
      LedgerEntry.create({
        walletId: command.walletId,
        accountType: "CUSTOMER_HELD",
        direction: "DEBIT",
        amount: total,
        entryType: "BILL_PAYMENT",
      }),
      LedgerEntry.create({
        accountType: "BILLER_PAYABLE",
        direction: "CREDIT",
        amount: billAmount,
        entryType: "BILL_PAYMENT",
      }),
    ];

    if (!feeAmount.isZero()) {
      entries.push(
        LedgerEntry.create({
          accountType: "FEE_INCOME",
          direction: "CREDIT",
          amount: feeAmount,
          entryType: "BILL_PAYMENT",
        }),
      );
    }

    if (commissionAmount && !commissionAmount.isZero()) {
      entries.push(
        LedgerEntry.create({
          accountType: "FEE_INCOME",
          direction: "DEBIT",
          amount: commissionAmount,
          entryType: "AGENT_COMMISSION",
        }),
        LedgerEntry.create({
          walletId: command.agentWalletId,
          accountType: "AGENT_WALLET",
          direction: "CREDIT",
          amount: commissionAmount,
          entryType: "AGENT_COMMISSION",
        }),
      );
    }

    const journal = LedgerJournal.balanced({
      transactionType: "BILL_PAYMENT",
      reference: command.paymentId,
      createdBy: actor.actorId,
      reason: actor.reason ?? "Biller confirmed payment",
      entries,
    });

    return this.repository.capture(
      command.walletId,
      journal,
      command.agentWalletId,
      actor.actorId,
      actor.actorRole,
    );
  }

  async release(
    command: ReleaseFundsCommand,
    actor: WalletActorContext,
  ): Promise<WalletOperationResultDto> {
    const amount = this.requireMoney(command.amount);
    const balance = await this.requireWalletBalance(command.walletId);
    const wallet = new Wallet(command.walletId, balance.userId);
    wallet.calculateOperation(
      WalletOperation.RELEASE,
      amount,
      Money.of(balance.availableBalance),
      Money.of(balance.heldBalance),
    );

    const journal = LedgerJournal.balanced({
      transactionType: "HOLD_RELEASED",
      reference: command.paymentId,
      createdBy: actor.actorId,
      reason: command.reason,
      entries: [
        LedgerEntry.create({
          walletId: command.walletId,
          accountType: "CUSTOMER_HELD",
          direction: "DEBIT",
          amount,
          entryType: "HOLD_RELEASED",
        }),
        LedgerEntry.create({
          walletId: command.walletId,
          accountType: "CUSTOMER_AVAILABLE",
          direction: "CREDIT",
          amount,
          entryType: "HOLD_RELEASED",
        }),
      ],
    });

    return this.repository.release(
      command.walletId,
      journal,
      actor.actorId,
      actor.actorRole,
    );
  }

  async requestRefund(command: RefundRequestCommand): Promise<RefundRequestDto> {
    RefundRequest.create({
      id: randomUUID(),
      paymentId: command.paymentId,
      requestedBy: command.requestedBy,
      amount: this.requireMoney(command.amount),
      reason: command.reason,
    });
    return this.repository.requestRefund(
      command.paymentId,
      command.requestedBy,
      this.requireMoney(command.amount).toFixedString(),
      command.reason,
    );
  }

  async approveRefund(command: RefundDecisionCommand): Promise<RefundRequestDto> {
    const refund = await this.requireRefund(command.refundRequestId);
    const entity = RefundRequest.create({
      id: refund.id,
      paymentId: refund.paymentId,
      requestedBy: refund.requestedBy,
      amount: Money.of(refund.refundAmount),
      reason: refund.reason,
    });
    if (refund.status === "APPROVED" || refund.status === "COMPLETED") {
      throw new ValidationError(
        "Refund is already approved or completed",
        "INVALID_REFUND_TRANSITION",
      );
    }
    entity.approve(command.reviewerId);
    return this.repository.approveRefund(
      command.refundRequestId,
      command.reviewerId,
      command.reason,
    );
  }

  async rejectRefund(command: RefundDecisionCommand): Promise<RefundRequestDto> {
    const refund = await this.requireRefund(command.refundRequestId);
    const entity = RefundRequest.create({
      id: refund.id,
      paymentId: refund.paymentId,
      requestedBy: refund.requestedBy,
      amount: Money.of(refund.refundAmount),
      reason: refund.reason,
    });
    entity.reject();
    return this.repository.rejectRefund(
      command.refundRequestId,
      command.reviewerId,
      command.reason,
    );
  }

  private async requireAccount(accountId: string): Promise<AccountDto> {
    const account = await this.repository.findAccountById(accountId);
    if (!account) {
      throw new NotFoundError("Account not found", "ACCOUNT_NOT_FOUND", { accountId });
    }
    return account;
  }

  private async requireWalletBalance(walletId: string): Promise<WalletBalanceDto> {
    const wallet = await this.repository.getBalance(walletId);
    if (!wallet) {
      throw new NotFoundError("Wallet not found", "WALLET_NOT_FOUND", { walletId });
    }
    return wallet;
  }

  private async requireRefund(refundRequestId: string): Promise<RefundRequestDto> {
    const refund = await this.repository.findRefund(refundRequestId);
    if (!refund) {
      throw new NotFoundError(
        "Refund request not found",
        "REFUND_REQUEST_NOT_FOUND",
        { refundRequestId },
      );
    }
    return refund;
  }

  private requireMoney(value: string): Money {
    const amount = Money.of(value);
    if (!amount.isPositive()) {
      throw new ValidationError("Money amount must be positive", "INVALID_MONEY_AMOUNT");
    }
    return amount;
  }

  private requireNonNegativeMoney(value: string): Money {
    const amount = Money.of(value);
    if (amount.isNegative()) {
      throw new ValidationError("Money amount cannot be negative", "INVALID_MONEY_AMOUNT");
    }
    return amount;
  }

  private requireOptionalMoney(value?: string): Money | undefined {
    return value ? this.requireMoney(value) : undefined;
  }
}
