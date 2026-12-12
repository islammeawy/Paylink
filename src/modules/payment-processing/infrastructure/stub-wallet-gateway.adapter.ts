import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { ValidationError } from "../../../shared/errors";
import { Money } from "../../../shared/money";
import type {
  CaptureHeldFundsCommand,
  HoldWalletFundsCommand,
  ReleaseWalletHoldCommand,
  WalletAccountContext,
  WalletGatewayPort,
  WalletOperationResult,
} from "../application";

/**
 * Phase 1 in-memory stub for Student 1's Accounts & Wallet module.
 * Enforces exact decimal Money math and dual-balance invariants until
 * AccountsWalletModule exports the transactional Prisma implementation.
 *
 * TODO(student1): Swap this provider for Student 1's exported wallet token.
 */
@Injectable()
export class StubWalletGatewayAdapter implements WalletGatewayPort {
  private readonly accounts = new Map<string, WalletAccountContext>();

  seedAccount(context: WalletAccountContext): void {
    this.accounts.set(context.customerId, {
      ...context,
      availableBalance: Money.of(context.availableBalance).toFixedString(),
      heldBalance: Money.of(context.heldBalance).toFixedString(),
    });
  }

  async getAccountContext(customerId: string): Promise<WalletAccountContext> {
    const existing = this.accounts.get(customerId);
    if (existing) {
      return { ...existing };
    }

    const defaultAccount: WalletAccountContext = {
      customerId,
      walletId: `stub-wallet-${customerId}`,
      userTier: "BASIC",
      isAgent: false,
      availableBalance: "1000.00",
      heldBalance: "0.00",
    };
    this.accounts.set(customerId, defaultAccount);
    return { ...defaultAccount };
  }

  async holdFunds(
    command: HoldWalletFundsCommand,
  ): Promise<WalletOperationResult> {
    const account = await this.getAccountContext(command.customerId);
    const amount = Money.of(command.totalAmount);
    const available = Money.of(account.availableBalance);
    const held = Money.of(account.heldBalance);

    if (available.lessThan(amount)) {
      throw new ValidationError(
        "Insufficient available wallet balance",
        "INSUFFICIENT_FUNDS",
        {
          customerId: command.customerId,
          availableBalance: available.toFixedString(),
          requestedAmount: amount.toFixedString(),
        },
        400,
      );
    }

    const nextAvailable = available.subtract(amount).toFixedString();
    const nextHeld = held.add(amount).toFixedString();

    this.accounts.set(command.customerId, {
      ...account,
      availableBalance: nextAvailable,
      heldBalance: nextHeld,
    });

    return {
      ledgerTransactionId: randomUUID(),
      walletId: account.walletId,
      availableBalance: nextAvailable,
      heldBalance: nextHeld,
      idempotencyKey: command.idempotencyKey,
      occurredAt: new Date(),
    };
  }

  async captureHeldFunds(
    command: CaptureHeldFundsCommand,
  ): Promise<WalletOperationResult> {
    const account = await this.getAccountContext(command.customerId);
    const amount = Money.of(command.totalAmount);
    const held = Money.of(account.heldBalance);

    if (held.lessThan(amount)) {
      throw new ValidationError(
        "Insufficient held wallet balance for capture",
        "INSUFFICIENT_HELD_FUNDS",
      );
    }

    const nextHeld = held.subtract(amount).toFixedString();
    this.accounts.set(command.customerId, {
      ...account,
      heldBalance: nextHeld,
    });

    return {
      ledgerTransactionId: randomUUID(),
      walletId: account.walletId,
      availableBalance: account.availableBalance,
      heldBalance: nextHeld,
      idempotencyKey: command.idempotencyKey,
      occurredAt: new Date(),
    };
  }

  async releaseHold(
    command: ReleaseWalletHoldCommand,
  ): Promise<WalletOperationResult> {
    const account = await this.getAccountContext(command.customerId);
    const amount = Money.of(command.totalAmount);
    const available = Money.of(account.availableBalance);
    const held = Money.of(account.heldBalance);

    if (held.lessThan(amount)) {
      throw new ValidationError(
        "Insufficient held wallet balance for release",
        "INSUFFICIENT_HELD_FUNDS",
      );
    }

    const nextAvailable = available.add(amount).toFixedString();
    const nextHeld = held.subtract(amount).toFixedString();

    this.accounts.set(command.customerId, {
      ...account,
      availableBalance: nextAvailable,
      heldBalance: nextHeld,
    });

    return {
      ledgerTransactionId: randomUUID(),
      walletId: account.walletId,
      availableBalance: nextAvailable,
      heldBalance: nextHeld,
      idempotencyKey: command.idempotencyKey,
      occurredAt: new Date(),
    };
  }
}
