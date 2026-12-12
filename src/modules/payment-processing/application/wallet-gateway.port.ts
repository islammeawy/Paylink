export const WALLET_GATEWAY_PORT = Symbol("WALLET_GATEWAY_PORT");

export type WalletAccountTier = "BASIC" | "VERIFIED";

export interface WalletAccountContext {
  customerId: string;
  walletId: string;
  userTier: WalletAccountTier;
  isAgent: boolean;
  availableBalance: string;
  heldBalance: string;
}

export interface HoldWalletFundsCommand {
  customerId: string;
  paymentId: string;
  totalAmount: string;
  idempotencyKey: string;
}

export interface CaptureHeldFundsCommand {
  customerId: string;
  paymentId: string;
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  agentId?: string;
  commissionAmount?: string;
  idempotencyKey: string;
}

export interface ReleaseWalletHoldCommand {
  customerId: string;
  paymentId: string;
  totalAmount: string;
  reason: string;
  idempotencyKey: string;
}

export interface WalletOperationResult {
  ledgerTransactionId: string;
  walletId: string;
  availableBalance: string;
  heldBalance: string;
  idempotencyKey: string;
  occurredAt: Date;
}

/**
 * Outbound application port defining the contract PaymentProcessing requires
 * from Student 1's Accounts & Wallet module (hold, capture, release).
 *
 * TODO(student1): Replace StubWalletGatewayAdapter binding with Student 1's
 * exported AccountsWalletModule provider once implemented.
 */
export interface WalletGatewayPort {
  getAccountContext(customerId: string): Promise<WalletAccountContext>;
  holdFunds(command: HoldWalletFundsCommand): Promise<WalletOperationResult>;
  captureHeldFunds(
    command: CaptureHeldFundsCommand,
  ): Promise<WalletOperationResult>;
  releaseHold(command: ReleaseWalletHoldCommand): Promise<WalletOperationResult>;
}
