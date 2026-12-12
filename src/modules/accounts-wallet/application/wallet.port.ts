export const WALLET_SERVICE = Symbol("WALLET_SERVICE");

export interface WalletActorContext {
  actorId: string;
  actorRole: string;
  reason?: string;
}

export interface RegisterAccountCommand {
  phoneNumber: string;
  fullName: string;
  nationalId?: string;
  role?: "CUSTOMER" | "AGENT";
}

export interface TopUpCommand {
  walletId: string;
  amount: string;
  reference: string;
  source: "SIMULATED_CARD" | "AGENT_CASH";
}

export interface HoldFundsCommand {
  walletId: string;
  amount: string;
  paymentId: string;
}

export interface CaptureFundsCommand {
  walletId: string;
  totalAmount: string;
  billAmount: string;
  feeAmount: string;
  paymentId: string;
  agentWalletId?: string;
  commissionAmount?: string;
}

export interface ReleaseFundsCommand {
  walletId: string;
  amount: string;
  paymentId: string;
  reason: string;
}

export interface RefundRequestCommand {
  paymentId: string;
  requestedBy: string;
  amount: string;
  reason: string;
}

export interface RefundDecisionCommand {
  refundRequestId: string;
  reviewerId: string;
  reason: string;
}

export interface AccountDto {
  id: string;
  phoneNumber: string;
  fullName: string;
  nationalId?: string;
  tier: "BASIC" | "VERIFIED";
  status: "ACTIVE" | "BLOCKED" | "CLOSED";
  role: "CUSTOMER" | "AGENT" | "SUPPORT" | "ADMIN";
  walletId: string | null;
}

export interface WalletBalanceDto {
  walletId: string;
  userId: string;
  currency: "EGP";
  availableBalance: string;
  heldBalance: string;
}

export interface LedgerHistoryDto {
  id: string;
  transactionType: string;
  entryType: string;
  accountType: string;
  direction: "DEBIT" | "CREDIT";
  amount: string;
  reference: string;
  reason: string;
  createdAt: Date;
}

export interface WalletOperationResultDto {
  walletId: string;
  availableBalance: string;
  heldBalance: string;
  journalId: string;
}

export interface RefundRequestDto {
  id: string;
  paymentId: string;
  requestedBy: string;
  reviewedBy?: string;
  refundAmount: string;
  status: "REQUESTED" | "APPROVED" | "REJECTED" | "COMPLETED";
  reason: string;
}

export interface WalletService {
  register(command: RegisterAccountCommand): Promise<AccountDto>;
  verify(accountId: string, nationalId: string): Promise<AccountDto>;
  findAccount(accountId: string): Promise<AccountDto>;
  searchAccounts(query: string): Promise<AccountDto[]>;
  getBalance(walletId: string): Promise<WalletBalanceDto>;
  getHistory(walletId: string): Promise<LedgerHistoryDto[]>;
  topUp(command: TopUpCommand, actor: WalletActorContext): Promise<WalletOperationResultDto>;
  hold(command: HoldFundsCommand, actor: WalletActorContext): Promise<WalletOperationResultDto>;
  capture(command: CaptureFundsCommand, actor: WalletActorContext): Promise<WalletOperationResultDto>;
  release(command: ReleaseFundsCommand, actor: WalletActorContext): Promise<WalletOperationResultDto>;
  requestRefund(command: RefundRequestCommand): Promise<RefundRequestDto>;
  approveRefund(command: RefundDecisionCommand): Promise<RefundRequestDto>;
  rejectRefund(command: RefundDecisionCommand): Promise<RefundRequestDto>;
}
