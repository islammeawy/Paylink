import { Prisma } from "@prisma/client";
import type { PrismaService } from "../../../src/infrastructure/database/prisma.service";
import { ConflictError } from "../../../src/shared/errors";
import { Biller, BillerServiceEntity } from "../../../src/modules/biller-catalog/domain";
import { PrismaBillerCatalogRepository } from "../../../src/modules/biller-catalog/infrastructure";

function createP2002Error(target: string[]): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(
    "Unique constraint failed",
    {
      code: "P2002",
      clientVersion: "6.19.3",
      meta: { target },
    },
  );
}

describe("PrismaBillerCatalogRepository P2002 error mapping", () => {
  it("maps Prisma P2002 on saveBiller to ConflictError (409)", async () => {
    const prismaMock = {
      biller: {
        upsert: jest.fn().mockRejectedValueOnce(createP2002Error(["code"])),
      },
    } as unknown as PrismaService;

    const repo = new PrismaBillerCatalogRepository(prismaMock);
    const biller = Biller.create({
      id: "b-1",
      code: "ELECTROCO",
      name: "ElectroCo",
      protocol: "REST_JSON",
      isActive: true,
    });

    await expect(repo.saveBiller(biller)).rejects.toMatchObject({
      name: "ConflictError",
      statusCode: 409,
      code: "BILLER_ALREADY_EXISTS",
    });
    await expect(
      (async () => {
        const repo2 = new PrismaBillerCatalogRepository({
          biller: {
            upsert: jest.fn().mockRejectedValueOnce(createP2002Error(["code"])),
          },
        } as unknown as PrismaService);
        return repo2.saveBiller(biller);
      })(),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("maps Prisma P2002 on saveService to ConflictError (409)", async () => {
    const prismaMock = {
      billerService: {
        upsert: jest
          .fn()
          .mockRejectedValueOnce(createP2002Error(["biller_id", "service_code"])),
      },
    } as unknown as PrismaService;

    const repo = new PrismaBillerCatalogRepository(prismaMock);
    const service = BillerServiceEntity.create({
      id: "s-1",
      billerId: "b-1",
      serviceCode: "ELECTRICITY",
      name: "Electricity",
      category: "ELECTRICITY",
      minAmount: "5.00",
      maxAmount: "10000.00",
      inputFields: [],
      isActive: true,
    });

    await expect(repo.saveService(service)).rejects.toMatchObject({
      name: "ConflictError",
      statusCode: 409,
      code: "BILLER_SERVICE_ALREADY_EXISTS",
    });
  });

  it("rethrows non-P2002 database errors untouched", async () => {
    const dbError = new Error("Connection lost");
    const prismaMock = {
      biller: {
        upsert: jest.fn().mockRejectedValueOnce(dbError),
      },
    } as unknown as PrismaService;

    const repo = new PrismaBillerCatalogRepository(prismaMock);
    const biller = Biller.create({
      id: "b-2",
      code: "AQUACO",
      name: "AquaCo",
      protocol: "SOAP_XML",
      isActive: true,
    });

    await expect(repo.saveBiller(biller)).rejects.toThrow("Connection lost");
  });
});
