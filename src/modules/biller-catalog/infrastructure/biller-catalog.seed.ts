import { Prisma, PrismaClient, type BillerCategory as PrismaBillerCategory } from "@prisma/client";
import { buildDatabaseUrl } from "../../../infrastructure/database/prisma.service";
import type { BillerCategory, InputFieldSchema } from "../domain";

interface SeedBillerDefinition {
  code: string;
  name: string;
  protocol: string;
  services: Array<{
    serviceCode: string;
    name: string;
    category: BillerCategory;
    minAmount: string;
    maxAmount: string;
    inputFields: InputFieldSchema[];
  }>;
}

const PRISMA_BILLER_CATEGORY: Record<BillerCategory, PrismaBillerCategory> = {
  ELECTRICITY: "ELECTRICITY",
  WATER: "WATER",
  MOBILE_TOPUP: "MOBILE_TOPUP",
  INTERNET: "INTERNET",
};

export const DEFAULT_BILLER_CATALOG_SEEDS: readonly SeedBillerDefinition[] = [
  {
    code: "ELECTROCO",
    name: "ElectroCo",
    protocol: "REST_JSON",
    services: [
      {
        serviceCode: "ELECTRICITY",
        name: "Electricity Bill Payment",
        category: "ELECTRICITY",
        minAmount: "5.00",
        maxAmount: "10000.00",
        inputFields: [
          {
            field: "meter_number",
            type: "regex",
            pattern: "^[0-9]{10}$",
            required: true,
            label: "Meter Number",
          },
        ],
      },
    ],
  },
  {
    code: "AQUACO",
    name: "AquaCo",
    protocol: "SOAP_XML",
    services: [
      {
        serviceCode: "WATER",
        name: "Water Bill Payment",
        category: "WATER",
        minAmount: "5.00",
        maxAmount: "10000.00",
        inputFields: [
          {
            field: "account_number",
            type: "regex",
            pattern: "^[0-9]{8,12}$",
            required: true,
            label: "Water Account Number",
          },
        ],
      },
    ],
  },
  {
    code: "TOPUPNET",
    name: "TopUpNet",
    protocol: "ASYNC_REST_WEBHOOK",
    services: [
      {
        serviceCode: "MOBILE_TOPUP",
        name: "Mobile Top-Up",
        category: "MOBILE_TOPUP",
        minAmount: "5.00",
        maxAmount: "1000.00",
        inputFields: [
          {
            field: "phone_number",
            type: "regex",
            pattern: "^01[0125][0-9]{8}$",
            required: true,
            label: "Mobile Number",
          },
        ],
      },
    ],
  },
  {
    code: "NETCO",
    name: "NetCo",
    protocol: "BATCH_CSV",
    services: [
      {
        serviceCode: "INTERNET",
        name: "Home Internet Bill",
        category: "INTERNET",
        minAmount: "50.00",
        maxAmount: "2000.00",
        inputFields: [
          {
            field: "landline_number",
            type: "regex",
            pattern: "^0[0-9]{8,9}$",
            required: true,
            label: "Landline Number",
          },
          {
            field: "subscriber_name",
            type: "string",
            required: false,
            label: "Subscriber Name",
          },
        ],
      },
    ],
  },
];

export async function seedBillerCatalog(prisma: PrismaClient): Promise<void> {
  for (const billerDef of DEFAULT_BILLER_CATALOG_SEEDS) {
    const biller = await prisma.biller.upsert({
      where: { code: billerDef.code },
      create: {
        code: billerDef.code,
        name: billerDef.name,
        protocol: billerDef.protocol,
        isActive: true,
      },
      update: {
        name: billerDef.name,
        protocol: billerDef.protocol,
      },
    });

    for (const svcDef of billerDef.services) {
      const inputFieldsJson =
        svcDef.inputFields as unknown as Prisma.InputJsonValue;

      await prisma.billerService.upsert({
        where: {
          billerId_serviceCode: {
            billerId: biller.id,
            serviceCode: svcDef.serviceCode,
          },
        },
        create: {
          billerId: biller.id,
          serviceCode: svcDef.serviceCode,
          name: svcDef.name,
          category: PRISMA_BILLER_CATEGORY[svcDef.category],
          minAmount: new Prisma.Decimal(svcDef.minAmount),
          maxAmount: new Prisma.Decimal(svcDef.maxAmount),
          inputFields: inputFieldsJson,
          isActive: true,
        },
        update: {
          name: svcDef.name,
          category: PRISMA_BILLER_CATEGORY[svcDef.category],
          minAmount: new Prisma.Decimal(svcDef.minAmount),
          maxAmount: new Prisma.Decimal(svcDef.maxAmount),
          inputFields: inputFieldsJson,
        },
      });
    }
  }
}

async function runSeedCli(): Promise<void> {
  const prisma = new PrismaClient({
    datasourceUrl: buildDatabaseUrl(),
  });

  try {
    await seedBillerCatalog(prisma);
    console.log("Biller catalog seed completed successfully.");
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  runSeedCli().catch((error) => {
    console.error("Biller catalog seed failed:", error);
    process.exit(1);
  });
}
