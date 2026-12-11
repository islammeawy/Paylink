import { NotFoundError, ValidationError } from "../../../src/shared/errors";
import type { AuditLogRecordInput, AuditLoggerPort } from "../../../src/shared/audit";
import {
  FraudChecksServiceImpl,
  type FraudChecksRepositoryPort,
  type ListFraudBlocksFilter,
} from "../../../src/modules/fraud-checks/application";
import { FraudBlock, FraudLimitsConfig } from "../../../src/modules/fraud-checks/domain";

class InMemoryFraudRepo implements FraudChecksRepositoryPort {
  public limits: FraudLimitsConfig = FraudLimitsConfig.createDefaults();
  public blocks: FraudBlock[] = [];
  public attempts: Array<{ customerId: string; attemptedAt: Date }> = [];

  async loadLimitsConfig(): Promise<FraudLimitsConfig> {
    return this.limits;
  }

  async saveLimitsConfig(config: FraudLimitsConfig): Promise<FraudLimitsConfig> {
    this.limits = config;
    return this.limits;
  }

  async findEffectiveBlock(
    customerId: string,
    now: Date,
  ): Promise<FraudBlock | null> {
    return (
      this.blocks.find(
        (b) => b.customerId === customerId && b.isEffectiveAt(now),
      ) ?? null
    );
  }

  async findBlockById(id: string): Promise<FraudBlock | null> {
    return this.blocks.find((b) => b.id === id) ?? null;
  }

  async listBlocks(
    filter: ListFraudBlocksFilter = {},
    now: Date = new Date(),
  ): Promise<FraudBlock[]> {
    return this.blocks.filter((b) => {
      if (filter.customerId && b.customerId !== filter.customerId) {
        return false;
      }
      if (filter.activeOnly && !b.isEffectiveAt(now)) {
        return false;
      }
      return true;
    });
  }

  async createBlock(block: FraudBlock): Promise<FraudBlock> {
    this.blocks.push(block);
    return block;
  }

  async deactivateBlock(id: string, now: Date): Promise<FraudBlock> {
    const index = this.blocks.findIndex((b) => b.id === id);
    if (index === -1) {
      throw new NotFoundError("Block not found", "FRAUD_BLOCK_NOT_FOUND");
    }
    const updated = this.blocks[index].deactivate(now);
    this.blocks[index] = updated;
    return updated;
  }

  async countVelocityAttemptsSince(
    customerId: string,
    windowStart: Date,
    now: Date,
  ): Promise<number> {
    return this.attempts.filter(
      (a) =>
        a.customerId === customerId &&
        a.attemptedAt.getTime() >= windowStart.getTime() &&
        a.attemptedAt.getTime() <= now.getTime(),
    ).length;
  }

  async recordVelocityAttempt(
    customerId: string,
    attemptedAt: Date,
  ): Promise<void> {
    this.attempts.push({ customerId, attemptedAt });
  }
}

class SpyAuditLogger implements AuditLoggerPort {
  public readonly entries: AuditLogRecordInput[] = [];

  async record(entry: AuditLogRecordInput): Promise<void> {
    this.entries.push(entry);
  }
}

describe("FraudChecksServiceImpl (Application Service)", () => {
  let repo: InMemoryFraudRepo;
  let auditLogger: SpyAuditLogger;
  let service: FraudChecksServiceImpl;
  const baseNow = new Date("2026-12-11T15:00:00.000Z");

  beforeEach(() => {
    repo = new InMemoryFraudRepo();
    auditLogger = new SpyAuditLogger();
    service = new FraudChecksServiceImpl(repo, auditLogger);
  });

  it("evaluates allowed payment, records velocity attempt, and triggers 10-min block on 6th attempt", async () => {
    for (let i = 0; i < 5; i += 1) {
      const attemptTime = new Date(baseNow.getTime() + i * 5_000);
      const res = await service.evaluate({
        customerId: "cust-vel",
        userTier: "BASIC",
        billAmount: "100.00",
        dailyUsedAmount: "0.00",
        now: attemptTime,
      });
      expect(res.allowed).toBe(true);
    }
    expect(repo.attempts).toHaveLength(5);
    expect(repo.blocks).toHaveLength(0);

    const sixthTime = new Date(baseNow.getTime() + 30_000);
    const sixth = await service.evaluate({
      customerId: "cust-vel",
      userTier: "BASIC",
      billAmount: "100.00",
      dailyUsedAmount: "0.00",
      now: sixthTime,
    });

    expect(sixth.allowed).toBe(false);
    expect(sixth.reasonCode).toBe("VELOCITY_LIMIT_EXCEEDED");
    expect(sixth.blockedUntil).toEqual(
      new Date(sixthTime.getTime() + 10 * 60_000),
    );
    expect(repo.blocks).toHaveLength(1);
    expect(repo.blocks[0].blockType).toBe("VELOCITY");
    expect(auditLogger.entries.at(-1)?.action).toBe("VELOCITY_AUTO_BLOCK");

    const statusDuringBlock = await service.isAccountBlocked(
      "cust-vel",
      new Date(sixthTime.getTime() + 60_000),
    );
    expect(statusDuringBlock.isBlocked).toBe(true);
    expect(statusDuringBlock.blockType).toBe("VELOCITY");

    const statusAfterExpiry = await service.isAccountBlocked(
      "cust-vel",
      new Date(sixthTime.getTime() + 10 * 60_000),
    );
    expect(statusAfterExpiry.isBlocked).toBe(false);
  });

  it("skips velocity recording/counting for idempotent replays and rejects active blocks", async () => {
    const replay = await service.evaluate({
      customerId: "cust-replay",
      userTier: "VERIFIED",
      billAmount: "500.00",
      dailyUsedAmount: "1000.00",
      isIdempotentReplay: true,
      now: baseNow,
    });
    expect(replay.allowed).toBe(true);
    expect(repo.attempts).toHaveLength(0);

    const createdBlock = await service.blockCustomer(
      {
        customerId: "cust-replay",
        reason: "Fraud escalation",
      },
      { actorId: "admin-1", actorRole: "ADMIN" },
    );
    expect(createdBlock.isActive).toBe(true);

    const blockedEval = await service.evaluate({
      customerId: "cust-replay",
      userTier: "VERIFIED",
      billAmount: "50.00",
      dailyUsedAmount: "0.00",
      now: baseNow,
    });
    expect(blockedEval.allowed).toBe(false);
    expect(blockedEval.reasonCode).toBe("ACCOUNT_BLOCKED");
    expect(repo.attempts).toHaveLength(0);

    const unblocked = await service.unblockCustomer(createdBlock.id, {
      actorId: "support-1",
      actorRole: "ADMIN",
      reason: "Verified customer ID",
    });
    expect(unblocked.isActive).toBe(false);
  });

  it("updates runtime fraud limits, audits changes, and validates errors cleanly", async () => {
    const updated = await service.updateLimits(
      {
        basicDailyLimit: "7500.00",
        velocityMaxAttempts: 3,
        reason: "Risk policy update",
      },
      { actorId: "admin-2", actorRole: "ADMIN" },
    );

    expect(updated.basicDailyLimit).toBe("7500.00");
    expect(updated.verifiedDailyLimit).toBe("30000.00");
    expect(updated.velocityMaxAttempts).toBe(3);
    expect(auditLogger.entries[0].action).toBe("UPDATE_FRAUD_LIMITS");

    await expect(
      service.updateLimits(
        { minPaymentAmount: "-1.00" },
        { actorId: "admin-2", actorRole: "ADMIN" },
      ),
    ).rejects.toThrow(ValidationError);

    await expect(
      service.unblockCustomer("missing-id", {
        actorId: "admin-2",
        actorRole: "ADMIN",
      }),
    ).rejects.toThrow(NotFoundError);
  });
});
