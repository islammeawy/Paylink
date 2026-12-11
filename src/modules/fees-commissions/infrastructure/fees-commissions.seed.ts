import { Prisma, PrismaClient } from "@prisma/client";
import { buildDatabaseUrl } from "../../../infrastructure/database/prisma.service";
import type { FeeStrategyType } from "../domain";

interface DefaultFeeSeedRule {
  billerCode: string;
  serviceCode: string;
  strategyType: FeeStrategyType;
  fixedFee?: string;
  percentageRate?: string;
  minFee?: string;
  tierThreshold?: string;
  feeUpToThreshold?: string;
  feeAboveThreshold?: string;
}

export const DEFAULT_FEE_CONFIG_SEEDS: readonly DefaultFeeSeedRule[] = [
  {
    billerCode: "ELECTROCO",
    serviceCode: "ELECTRICITY",
    strategyType: "FIXED",
    fixedFee: "2.50",
  },
  {
    billerCode: "AQUACO",
    serviceCode: "WATER",
    strategyType: "FIXED",
    fixedFee: "2.50",
  },
  {
    billerCode: "TOPUPNET",
    serviceCode: "MOBILE_TOPUP",
    strategyType: "PERCENTAGE_MIN",
    percentageRate: "1.5",
    minFee: "1.00",
  },
  {
    billerCode: "NETCO",
    serviceCode: "INTERNET",
    strategyType: "TIERED",
    tierThreshold: "200.00",
    feeUpToThreshold: "2.00",
    feeAboveThreshold: "4.00",
  },
];

export const DEFAULT_FEE_SYSTEM_CONFIGS: ReadonlyArray<{
  key: string;
  value: string;
  description: string;
}> = [
  {
    key: "fees.agent_commission_rate",
    value: "40",
    description: "Percentage of customer service fee paid to retail agents",
  },
  {
    key: "fees.rounding_mode",
    value: "HALF_UP",
    description: "Exact decimal rounding mode for percentage fees and commissions",
  },
];

export async function seedFeesAndCommissions(
  prisma: PrismaClient,
): Promise<void> {
  for (const sysCfg of DEFAULT_FEE_SYSTEM_CONFIGS) {
    await prisma.systemConfig.upsert({
      where: { key: sysCfg.key },
      create: sysCfg,
      update: {},
    });
  }

  for (const rule of DEFAULT_FEE_CONFIG_SEEDS) {
    const service = await prisma.billerService.findFirst({
      where: {
        serviceCode: rule.serviceCode,
        biller: { code: rule.billerCode },
      },
    });

    if (!service) {
      continue;
    }

    const existingActive = await prisma.feeConfiguration.findFirst({
      where: { serviceId: service.id, isActive: true },
    });

    if (existingActive) {
      continue;
    }

    await prisma.feeConfiguration.create({
      data: {
        serviceId: service.id,
        strategyType: rule.strategyType,
        fixedFee: rule.fixedFee ? new Prisma.Decimal(rule.fixedFee) : null,
        percentageRate: rule.percentageRate
          ? new Prisma.Decimal(rule.percentageRate)
          : null,
        minFee: rule.minFee ? new Prisma.Decimal(rule.minFee) : null,
        tierThreshold: rule.tierThreshold
          ? new Prisma.Decimal(rule.tierThreshold)
          : null,
        feeUpToThreshold: rule.feeUpToThreshold
          ? new Prisma.Decimal(rule.feeUpToThreshold)
          : null,
        feeAboveThreshold: rule.feeAboveThreshold
          ? new Prisma.Decimal(rule.feeAboveThreshold)
          : null,
        isActive: true,
      },
    });
  }
}

async function runSeedCli(): Promise<void> {
  const prisma = new PrismaClient({
    datasourceUrl: buildDatabaseUrl(),
  });

  try {
    await seedFeesAndCommissions(prisma);
    console.log("Fees & commissions seed completed successfully.");
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  runSeedCli().catch((error) => {
    console.error("Fees & commissions seed failed:", error);
    process.exit(1);
  });
}
