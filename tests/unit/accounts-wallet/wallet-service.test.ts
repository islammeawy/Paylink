import { ValidationError } from "../../../src/shared/errors";
import { WalletServiceImpl } from "../../../src/modules/accounts-wallet/application/wallet.service";
import type { WalletRepositoryPort } from "../../../src/modules/accounts-wallet/application/wallet.repository.port";

function repositoryMock(overrides: Partial<WalletRepositoryPort> = {}): jest.Mocked<WalletRepositoryPort> {
  return {
    registerAccount: jest.fn(),
    findAccountById: jest.fn(),
    findAccountByPhone: jest.fn(),
    searchAccounts: jest.fn(),
    verifyAccount: jest.fn(),
    getBalance: jest.fn(),
    getHistory: jest.fn(),
    topUp: jest.fn(),
    hold: jest.fn(),
    capture: jest.fn(),
    release: jest.fn(),
    requestRefund: jest.fn(),
    findRefund: jest.fn(),
    approveRefund: jest.fn(),
    rejectRefund: jest.fn(),
    ...overrides,
  } as jest.Mocked<WalletRepositoryPort>;
}

describe("WalletServiceImpl", () => {
  it("rejects a hold before posting when available balance is insufficient", async () => {
    const repository = repositoryMock({
      getBalance: jest.fn().mockResolvedValue({
        walletId: "wallet-1",
        userId: "customer-1",
        currency: "EGP",
        availableBalance: "300.00",
        heldBalance: "0.00",
      }),
    });
    const service = new WalletServiceImpl(repository);

    await expect(
      service.hold(
        { walletId: "wallet-1", amount: "352.50", paymentId: "PAY-1" },
        { actorId: "customer-1", actorRole: "CUSTOMER" },
      ),
    ).rejects.toMatchObject({
      code: "INSUFFICIENT_FUNDS",
    });
    expect(repository.hold).not.toHaveBeenCalled();
  });

  it("posts a top-up as a balanced SUSPENSE to AVAILABLE journal", async () => {
    const repository = repositoryMock({
      getBalance: jest.fn().mockResolvedValue({
        walletId: "wallet-1",
        userId: "customer-1",
        currency: "EGP",
        availableBalance: "100.00",
        heldBalance: "0.00",
      }),
      topUp: jest.fn().mockResolvedValue({
        walletId: "wallet-1",
        availableBalance: "200.00",
        heldBalance: "0.00",
        journalId: "journal-1",
      }),
    });
    const service = new WalletServiceImpl(repository);

    await expect(
      service.topUp(
        {
          walletId: "wallet-1",
          amount: "100.00",
          reference: "TOP-1",
          source: "SIMULATED_CARD",
        },
        { actorId: "customer-1", actorRole: "CUSTOMER", reason: "Card top-up" },
      ),
    ).resolves.toMatchObject({
      availableBalance: "200.00",
      journalId: "journal-1",
    });

    expect(repository.topUp).toHaveBeenCalledTimes(1);
    const journal = (repository.topUp as jest.Mock).mock.calls[0][1];
    expect(journal.isBalanced()).toBe(true);
  });

  it("rejects capture totals that do not equal bill amount plus fee", async () => {
    const repository = repositoryMock({
      getBalance: jest.fn().mockResolvedValue({
        walletId: "wallet-1",
        userId: "customer-1",
        currency: "EGP",
        availableBalance: "100.00",
        heldBalance: "352.50",
      }),
    });
    const service = new WalletServiceImpl(repository);

    await expect(
      service.capture(
        {
          walletId: "wallet-1",
          totalAmount: "351.00",
          billAmount: "350.00",
          feeAmount: "2.50",
          paymentId: "PAY-1",
        },
        { actorId: "customer-1", actorRole: "CUSTOMER" },
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
