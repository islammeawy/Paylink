import { PrismaClient } from "@prisma/client";
import { buildDatabaseUrl } from "../../../infrastructure/database/prisma.service";
import { FRAUD_SYSTEM_CONFIG_KEYS } from "../application";
import { DEFAULT_FRAUD_RULE_VALUES } from "../domain";

export const DEFAULT_FRAUD_SYSTEM_CONFIGS: ReadonlyArray<{
  key: string;
  value: string;
  description: string;
}> = [
  {
    key: FRAUD_SYSTEM_CONFIG_KEYS.basicDailyLimit,
    value: DEFAULT_FRAUD_RULE_VALUES.basicDailyLimit,
    description: "Cumulative UTC daily payment cap for BASIC accounts in EGP",
  },
  {
    key: FRAUD_SYSTEM_CONFIG_KEYS.verifiedDailyLimit,
    value: DEFAULT_FRAUD_RULE_VALUES.verifiedDailyLimit,
    description: "Cumulative UTC daily payment cap for VERIFIED accounts in EGP",
  },
  {
    key: FRAUD_SYSTEM_CONFIG_KEYS.minPaymentAmount,
    value: DEFAULT_FRAUD_RULE_VALUES.minPaymentAmount,
    description: "Global minimum single bill payment amount in EGP",
  },
  {
    key: FRAUD_SYSTEM_CONFIG_KEYS.maxPaymentAmount,
    value: DEFAULT_FRAUD_RULE_VALUES.maxPaymentAmount,
    description: "Global maximum single bill payment amount in EGP",
  },
  {
    key: FRAUD_SYSTEM_CONFIG_KEYS.velocityMaxAttempts,
    value: String(DEFAULT_FRAUD_RULE_VALUES.velocityMaxAttempts),
    description: "Maximum allowed payment attempts before velocity block triggers",
  },
  {
    key: FRAUD_SYSTEM_CONFIG_KEYS.velocityWindowSeconds,
    value: String(DEFAULT_FRAUD_RULE_VALUES.velocityWindowSeconds),
    description: "Rolling window length in seconds for payment velocity checks",
  },
  {
    key: FRAUD_SYSTEM_CONFIG_KEYS.velocityBlockMinutes,
    value: String(DEFAULT_FRAUD_RULE_VALUES.velocityBlockMinutes),
    description: "Duration in minutes of automated temporary velocity blocks",
  },
];

/**
 * Idempotently seeds default PayLink fraud rules into `system_configs`.
 * Never overwrites runtime admin updates (`update: {}`).
 */
export async function seedFraudChecksConfig(
  prisma: PrismaClient,
): Promise<void> {
  for (const config of DEFAULT_FRAUD_SYSTEM_CONFIGS) {
    await prisma.systemConfig.upsert({
      where: { key: config.key },
      create: config,
      update: {},
    });
  }
}

async function runSeedCli(): Promise<void> {
  const prisma = new PrismaClient({
    datasourceUrl: buildDatabaseUrl(),
  });

  try {
    await seedFraudChecksConfig(prisma);
    console.log("Fraud checks seed completed successfully.");
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  runSeedCli().catch((error) => {
    console.error("Fraud checks seed failed:", error);
    process.exit(1);
  });
}
