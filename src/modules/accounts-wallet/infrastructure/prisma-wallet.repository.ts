import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../../infrastructure/database/prisma.service";
import { ConflictError, NotFoundError, ValidationError } from "../../../shared/errors";
import { Money } from "../../../shared/money";
import { LedgerEntry, LedgerJournal } from "../domain";
import type {
  RegisterAccountRecord,
  WalletRepositoryPort,
} from "../application/wallet.repository.port";
import type {
  AccountDto,
  LedgerHistoryDto,
  RefundRequestDto,
  WalletBalanceDto,
  WalletOperationResultDto,
} from "../application/wallet.port";

@Injectable()
export class PrismaWalletRepository implements WalletRepositoryPort {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
  ) {}

  async registerAccount(record: RegisterAccountRecord): Promise<AccountDto> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { phoneNumber: record.phoneNumber },
      });
      if (existing) {
        throw new ConflictError(
          "Mobile number already registered",
          "MOBILE_NUMBER_ALREADY_REGISTERED",
          { phoneNumber: record.phoneNumber },
        );
      }

      const user = await tx.user.create({
        data: {
          id: randomUUID(),
          phoneNumber: record.phoneNumber,
          fullName: record.fullName,
          nationalId: record.nationalId,
          tier: "BASIC",
          status: "ACTIVE",
          role: record.role,
        },
      });
      const wallet = await tx.wallet.create({
        data: {
          id: randomUUID(),
          userId: user.id,
          currency: "EGP",
        },
      });

      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: user.id,
          actorRole: record.role,
          action: "ACCOUNT_REGISTERED",
          targetEntity: "Account",
          referenceId: user.id,
          newValue: this.toJson({
            accountId: user.id,
            walletId: wallet.id,
            tier: user.tier,
          }),
          reason: "Initial account and wallet registration",
          payloadHash: this.payloadHash({ phoneNumber: record.phoneNumber }),
        },
      });

      return this.toAccountDto(user, wallet.id);
    });
  }

  async findAccountById(accountId: string): Promise<AccountDto | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: accountId },
      include: { wallet: true },
    });
    return user ? this.toAccountDto(user, user.wallet?.id ?? null) : null;
  }

  async findAccountByPhone(phoneNumber: string): Promise<AccountDto | null> {
    const user = await this.prisma.user.findUnique({
      where: { phoneNumber },
      include: { wallet: true },
    });
    return user ? this.toAccountDto(user, user.wallet?.id ?? null) : null;
  }

  async searchAccounts(query: string): Promise<AccountDto[]> {
    const users = await this.prisma.user.findMany({
      where: {
        OR: [
          { id: { contains: query, mode: "insensitive" } },
          { phoneNumber: { contains: query, mode: "insensitive" } },
          { fullName: { contains: query, mode: "insensitive" } },
          { nationalId: { contains: query, mode: "insensitive" } },
        ],
      },
      include: { wallet: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return users.map((user) => this.toAccountDto(user, user.wallet?.id ?? null));
  }

  async verifyAccount(accountId: string, nationalId: string): Promise<AccountDto> {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: accountId },
        include: { wallet: true },
      });
      if (!user) {
        throw new NotFoundError("Account not found", "ACCOUNT_NOT_FOUND", { accountId });
      }

      const updated = await tx.user.update({
        where: { id: accountId },
        data: { nationalId, tier: "VERIFIED" },
        include: { wallet: true },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: accountId,
          actorRole: "SUPPORT",
          action: "ACCOUNT_VERIFIED",
          targetEntity: "Account",
          referenceId: accountId,
          oldValue: this.toJson({ tier: user.tier }),
          newValue: this.toJson({ tier: updated.tier }),
          reason: "Account upgraded to VERIFIED",
          payloadHash: this.payloadHash({ accountId, nationalId }),
        },
      });
      return this.toAccountDto(updated, updated.wallet?.id ?? null);
    });
  }

  async getBalance(walletId: string): Promise<WalletBalanceDto> {
    const wallet = await this.prisma.wallet.findUnique({ where: { id: walletId } });
    if (!wallet) {
      throw new NotFoundError("Wallet not found", "WALLET_NOT_FOUND", { walletId });
    }
    return this.calculateBalance(walletId, wallet.userId, wallet.currency);
  }

  async getHistory(walletId: string): Promise<LedgerHistoryDto[]> {
    const rows = await this.prisma.ledgerEntry.findMany({
      where: { walletId },
      include: { transaction: true },
      orderBy: { createdAt: "desc" },
      take: 500,
    });

    return rows.map((row) => ({
      id: row.id,
      transactionType: row.transaction.transactionType,
      entryType: row.entryType,
      accountType: row.accountType,
      direction: row.direction,
      amount: row.amount.toString(),
      reference: row.transaction.reference,
      reason: row.transaction.reason,
      createdAt: row.createdAt,
    }));
  }

  async topUp(
    walletId: string,
    journal: LedgerJournal,
    actorId: string,
    actorRole: string,
  ): Promise<WalletOperationResultDto> {
    return this.postLockedJournal(
      walletId,
      journal,
      actorId,
      actorRole,
      "TOP_UP",
    );
  }

  async hold(
    walletId: string,
    journal: LedgerJournal,
    actorId: string,
    actorRole: string,
  ): Promise<WalletOperationResultDto> {
    return this.postLockedJournal(
      walletId,
      journal,
      actorId,
      actorRole,
      "HOLD_PLACED",
    );
  }

  async capture(
    walletId: string,
    journal: LedgerJournal,
    agentWalletId: string | undefined,
    actorId: string,
    actorRole: string,
  ): Promise<WalletOperationResultDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockWallet(tx, walletId);
      if (agentWalletId) {
        await this.lockWallet(tx, agentWalletId);
      }

      const wallet = await tx.wallet.findUnique({ where: { id: walletId } });
      if (!wallet) {
        throw new NotFoundError("Wallet not found", "WALLET_NOT_FOUND", { walletId });
      }

      const balance = await this.calculateBalanceTx(tx, walletId, wallet.userId, wallet.currency);
      const heldEntry = journal.entries.find(
        (entry) => entry.accountType === "CUSTOMER_HELD" && entry.direction === "DEBIT",
      );
      if (!heldEntry) {
        throw new ValidationError("Capture journal is missing held debit", "INVALID_CAPTURE_JOURNAL");
      }
      if (Money.of(balance.heldBalance).lessThan(heldEntry.amount)) {
        throw new ValidationError(
          "Insufficient held balance",
          "INSUFFICIENT_HELD_BALANCE",
          { held: balance.heldBalance, required: heldEntry.amount.toFixedString() },
        );
      }

      const journalId = await this.postJournalTx(tx, journal, actorId, actorRole);
      const nextBalance = await this.calculateBalanceTx(tx, walletId, wallet.userId, wallet.currency);
      return {
        walletId,
        availableBalance: nextBalance.availableBalance,
        heldBalance: nextBalance.heldBalance,
        journalId,
      };
    });
  }

  async release(
    walletId: string,
    journal: LedgerJournal,
    actorId: string,
    actorRole: string,
  ): Promise<WalletOperationResultDto> {
    return this.postLockedJournal(
      walletId,
      journal,
      actorId,
      actorRole,
      "HOLD_RELEASED",
    );
  }

  async requestRefund(
    paymentId: string,
    requestedBy: string,
    amount: string,
    reason: string,
  ): Promise<RefundRequestDto> {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!payment) {
        throw new NotFoundError("Payment not found", "PAYMENT_NOT_FOUND", { paymentId });
      }
      const existing = await tx.refundRequest.findUnique({ where: { paymentId } });
      if (existing) {
        throw new ConflictError(
          "A refund request already exists for this payment",
          "REFUND_REQUEST_ALREADY_EXISTS",
          { paymentId },
        );
      }

      const refund = await tx.refundRequest.create({
        data: {
          id: randomUUID(),
          paymentId,
          requestedBy,
          refundAmount: new Prisma.Decimal(amount),
          status: "REQUESTED",
          reason,
        },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: requestedBy,
          actorRole: "CUSTOMER",
          action: "REFUND_REQUESTED",
          targetEntity: "RefundRequest",
          referenceId: refund.id,
          newValue: this.toJson({ status: refund.status, amount }),
          reason,
          payloadHash: this.payloadHash({ paymentId, requestedBy, amount, reason }),
        },
      });
      return this.toRefundDto(refund);
    });
  }

  async findRefund(refundRequestId: string): Promise<RefundRequestDto | null> {
    const refund = await this.prisma.refundRequest.findUnique({
      where: { id: refundRequestId },
    });
    return refund ? this.toRefundDto(refund) : null;
  }

  async approveRefund(
    refundRequestId: string,
    reviewerId: string,
    reason: string,
  ): Promise<RefundRequestDto> {
    return this.prisma.$transaction(async (tx) => {
      const refund = await tx.refundRequest.findUnique({ where: { id: refundRequestId } });
      if (!refund) {
        throw new NotFoundError(
          "Refund request not found",
          "REFUND_REQUEST_NOT_FOUND",
          { refundRequestId },
        );
      }
      if (refund.status !== "REQUESTED") {
        throw new ValidationError(
          "Only requested refunds can be approved",
          "INVALID_REFUND_TRANSITION",
        );
      }
      const updated = await tx.refundRequest.update({
        where: { id: refundRequestId },
        data: { status: "APPROVED", reviewedBy: reviewerId },
      });

      const targetWallet = await tx.wallet.findFirst({
        where: { userId: refund.requestedBy },
        select: { id: true },
      });
      if (targetWallet) {
        await this.lockWallet(tx, targetWallet.id);
        const refundAmount = Money.of(refund.refundAmount.toString());
        const journal = LedgerJournal.balanced({
          transactionType: "REFUND",
          reference: refundRequestId,
          createdBy: reviewerId,
          reason,
          entries: [
            LedgerEntry.create({
              walletId: targetWallet.id,
              accountType: "CUSTOMER_AVAILABLE",
              direction: "CREDIT",
              amount: refundAmount,
              entryType: "REFUND",
            }),
            LedgerEntry.create({
              accountType: "BILLER_PAYABLE",
              direction: "DEBIT",
              amount: refundAmount,
              entryType: "REFUND",
            }),
          ],
        });
        await this.postJournalTx(tx, journal, reviewerId, "ADMIN");
      }

      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: reviewerId,
          actorRole: "SUPPORT",
          action: "REFUND_APPROVED",
          targetEntity: "RefundRequest",
          referenceId: refundRequestId,
          oldValue: this.toJson({ status: refund.status }),
          newValue: this.toJson({ status: updated.status }),
          reason,
          payloadHash: this.payloadHash({ refundRequestId, reviewerId, reason }),
        },
      });
      return this.toRefundDto(updated);
    });
  }

  async rejectRefund(
    refundRequestId: string,
    reviewerId: string,
    reason: string,
  ): Promise<RefundRequestDto> {
    return this.prisma.$transaction(async (tx) => {
      const refund = await tx.refundRequest.findUnique({ where: { id: refundRequestId } });
      if (!refund) {
        throw new NotFoundError(
          "Refund request not found",
          "REFUND_REQUEST_NOT_FOUND",
          { refundRequestId },
        );
      }
      if (refund.status !== "REQUESTED") {
        throw new ValidationError(
          "Only requested refunds can be rejected",
          "INVALID_REFUND_TRANSITION",
        );
      }
      const updated = await tx.refundRequest.update({
        where: { id: refundRequestId },
        data: { status: "REJECTED", reviewedBy: reviewerId },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: reviewerId,
          actorRole: "SUPPORT",
          action: "REFUND_REJECTED",
          targetEntity: "RefundRequest",
          referenceId: refundRequestId,
          oldValue: this.toJson({ status: refund.status }),
          newValue: this.toJson({ status: updated.status }),
          reason,
          payloadHash: this.payloadHash({ refundRequestId, reviewerId, reason }),
        },
      });
      return this.toRefundDto(updated);
    });
  }

  private async postLockedJournal(
    walletId: string,
    journal: LedgerJournal,
    actorId: string,
    actorRole: string,
    operation: "TOP_UP" | "HOLD_PLACED" | "HOLD_RELEASED",
  ): Promise<WalletOperationResultDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockWallet(tx, walletId);
      const wallet = await tx.wallet.findUnique({ where: { id: walletId } });
      if (!wallet) {
        throw new NotFoundError("Wallet not found", "WALLET_NOT_FOUND", { walletId });
      }

      const balance = await this.calculateBalanceTx(tx, walletId, wallet.userId, wallet.currency);
      const relevantEntry = journal.entries.find(
        (entry) => entry.walletId === walletId,
      );
      if (!relevantEntry) {
        throw new ValidationError("Journal does not affect the wallet", "INVALID_WALLET_JOURNAL");
      }

      if (operation === "HOLD_PLACED") {
        const holdEntry = journal.entries.find(
          (entry) => entry.accountType === "CUSTOMER_AVAILABLE" && entry.direction === "DEBIT",
        );
        if (!holdEntry || Money.of(balance.availableBalance).lessThan(holdEntry.amount)) {
          throw new ValidationError(
            "Insufficient available balance",
            "INSUFFICIENT_FUNDS",
            { available: balance.availableBalance, required: holdEntry?.amount.toFixedString() },
          );
        }
      }

      if (operation === "HOLD_RELEASED") {
        const releaseEntry = journal.entries.find(
          (entry) => entry.accountType === "CUSTOMER_HELD" && entry.direction === "DEBIT",
        );
        if (!releaseEntry || Money.of(balance.heldBalance).lessThan(releaseEntry.amount)) {
          throw new ValidationError(
            "Insufficient held balance",
            "INSUFFICIENT_HELD_BALANCE",
            { held: balance.heldBalance, required: releaseEntry?.amount.toFixedString() },
          );
        }
      }

      const journalId = await this.postJournalTx(tx, journal, actorId, actorRole);
      const nextBalance = await this.calculateBalanceTx(tx, walletId, wallet.userId, wallet.currency);
      return {
        walletId,
        availableBalance: nextBalance.availableBalance,
        heldBalance: nextBalance.heldBalance,
        journalId,
      };
    });
  }

  private async lockWallet(tx: Prisma.TransactionClient, walletId: string): Promise<void> {
    const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT "id" FROM "wallets" WHERE "id" = ${walletId} FOR UPDATE
    `);
    if (rows.length !== 1) {
      throw new NotFoundError("Wallet not found", "WALLET_NOT_FOUND", { walletId });
    }
  }

  private async postJournalTx(
    tx: Prisma.TransactionClient,
    journal: LedgerJournal,
    actorId: string,
    actorRole: string,
  ): Promise<string> {
    const journalId = randomUUID();
    await tx.ledgerTransaction.create({
      data: {
        id: journalId,
        paymentId: journal.reference.startsWith("PAY") ? journal.reference : null,
        transactionType: journal.transactionType,
        reference: journal.reference,
        createdBy: actorId,
        reason: journal.reason,
      },
    });

    await tx.ledgerEntry.createMany({
      data: journal.entries.map((entry) => ({
        id: randomUUID(),
        transactionId: journalId,
        walletId: entry.walletId ?? null,
        accountType: entry.accountType,
        direction: entry.direction,
        amount: new Prisma.Decimal(entry.amount.toFixedString()),
        entryType: entry.entryType,
      })),
    });

    await tx.auditLog.create({
      data: {
        id: randomUUID(),
        actorId,
        actorRole,
        action: journal.transactionType,
        targetEntity: "LedgerTransaction",
        referenceId: journalId,
        newValue: this.toJson({
          transactionType: journal.transactionType,
          reference: journal.reference,
          entries: journal.entries.map((entry) => ({
            accountType: entry.accountType,
            direction: entry.direction,
            amount: entry.amount.toFixedString(),
          })),
        }),
        reason: journal.reason,
        payloadHash: this.payloadHash({
          journalId,
          reference: journal.reference,
          entries: journal.entries,
        }),
      },
    });

    return journalId;
  }

  private async calculateBalance(
    walletId: string,
    userId: string,
    currency: string,
  ): Promise<WalletBalanceDto> {
    const rows = await this.prisma.ledgerEntry.findMany({
      where: { walletId },
      select: { accountType: true, direction: true, amount: true },
    });
    return this.sumBalance(walletId, userId, currency, rows);
  }

  private async calculateBalanceTx(
    tx: Prisma.TransactionClient,
    walletId: string,
    userId: string,
    currency: string,
  ): Promise<WalletBalanceDto> {
    const rows = await tx.ledgerEntry.findMany({
      where: { walletId },
      select: { accountType: true, direction: true, amount: true },
    });
    return this.sumBalance(walletId, userId, currency, rows);
  }

  private sumBalance(
    walletId: string,
    userId: string,
    currency: string,
    rows: Array<{ accountType: string; direction: string; amount: Prisma.Decimal }>,
  ): WalletBalanceDto {
    let available = Money.zero();
    let held = Money.zero();

    for (const row of rows) {
      const amount = Money.of(row.amount.toString());
      if (row.accountType === "CUSTOMER_AVAILABLE") {
        available = row.direction === "CREDIT" ? available.add(amount) : available.subtract(amount);
      }
      if (row.accountType === "CUSTOMER_HELD") {
        held = row.direction === "CREDIT" ? held.add(amount) : held.subtract(amount);
      }
    }

    if (available.isNegative() || held.isNegative()) {
      throw new ValidationError(
        "Wallet balance cannot be negative",
        "NEGATIVE_WALLET_BALANCE",
        { walletId, available: available.toFixedString(), held: held.toFixedString() },
      );
    }

    return {
      walletId,
      userId,
      currency: "EGP",
      availableBalance: available.toFixedString(),
      heldBalance: held.toFixedString(),
    };
  }

  private toAccountDto(
    user:
      | { id: string; phoneNumber: string; fullName: string; nationalId: string | null; tier: string; status: string; role: string }
      | Prisma.UserGetPayload<{ include: { wallet: true } }>,
    walletId: string | null,
  ): AccountDto {
    return {
      id: user.id,
      phoneNumber: user.phoneNumber,
      fullName: user.fullName,
      nationalId: user.nationalId ?? undefined,
      tier: user.tier as AccountDto["tier"],
      status: user.status as AccountDto["status"],
      role: user.role as AccountDto["role"],
      walletId,
    };
  }

  private toRefundDto(refund: {
    id: string;
    paymentId: string;
    requestedBy: string;
    reviewedBy: string | null;
    refundAmount: Prisma.Decimal;
    status: string;
    reason: string;
  }): RefundRequestDto {
    return {
      id: refund.id,
      paymentId: refund.paymentId,
      requestedBy: refund.requestedBy,
      reviewedBy: refund.reviewedBy ?? undefined,
      refundAmount: refund.refundAmount.toString(),
      status: refund.status as RefundRequestDto["status"],
      reason: refund.reason,
    };
  }

  private toJson(value: unknown): Prisma.InputJsonValue {
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  }

  private payloadHash(value: unknown): string {
    return createHash("sha256").update(JSON.stringify(value)).digest("hex");
  }
}
