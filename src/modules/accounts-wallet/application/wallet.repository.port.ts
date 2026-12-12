import type { LedgerJournal } from "../domain";
import type {
  AccountDto,
  LedgerHistoryDto,
  RefundRequestDto,
  WalletBalanceDto,
  WalletOperationResultDto,
} from "./wallet.port";

export const WALLET_REPOSITORY = Symbol("WALLET_REPOSITORY");

export interface RegisterAccountRecord {
  phoneNumber: string;
  fullName: string;
  nationalId?: string;
  role: "CUSTOMER" | "AGENT";
}

export interface WalletRepositoryPort {
  registerAccount(record: RegisterAccountRecord): Promise<AccountDto>;
  findAccountById(accountId: string): Promise<AccountDto | null>;
  findAccountByPhone(phoneNumber: string): Promise<AccountDto | null>;
  searchAccounts(query: string): Promise<AccountDto[]>;
  verifyAccount(accountId: string, nationalId: string): Promise<AccountDto>;

  getBalance(walletId: string): Promise<WalletBalanceDto>;
  getHistory(walletId: string): Promise<LedgerHistoryDto[]>;

  topUp(
    walletId: string,
    journal: LedgerJournal,
    actorId: string,
    actorRole: string,
  ): Promise<WalletOperationResultDto>;
  hold(
    walletId: string,
    journal: LedgerJournal,
    actorId: string,
    actorRole: string,
  ): Promise<WalletOperationResultDto>;
  capture(
    walletId: string,
    journal: LedgerJournal,
    agentWalletId: string | undefined,
    actorId: string,
    actorRole: string,
  ): Promise<WalletOperationResultDto>;
  release(
    walletId: string,
    journal: LedgerJournal,
    actorId: string,
    actorRole: string,
  ): Promise<WalletOperationResultDto>;

  requestRefund(
    paymentId: string,
    requestedBy: string,
    amount: string,
    reason: string,
  ): Promise<RefundRequestDto>;
  findRefund(refundRequestId: string): Promise<RefundRequestDto | null>;
  approveRefund(
    refundRequestId: string,
    reviewerId: string,
    reason: string,
  ): Promise<RefundRequestDto>;
  rejectRefund(
    refundRequestId: string,
    reviewerId: string,
    reason: string,
  ): Promise<RefundRequestDto>;
}
