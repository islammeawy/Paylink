import { NestFactory } from "@nestjs/core";
import type { INestApplicationContext } from "@nestjs/common";
import { DatabaseModule } from "../../src/infrastructure/database/database.module";
import { PrismaService } from "../../src/infrastructure/database/prisma.service";

describe("DatabaseModule & PrismaService integration", () => {
  let context: INestApplicationContext;
  let prisma: PrismaService;

  beforeAll(async () => {
    context = await NestFactory.createApplicationContext(DatabaseModule, {
      logger: false,
    });
    prisma = context.get(PrismaService);
  });

  afterAll(async () => {
    await context.close();
  });

  it("resolves PrismaService from DatabaseModule via NestJS DI", () => {
    expect(prisma).toBeDefined();
    expect(prisma.constructor.name).toBe("PrismaService");
    expect(typeof prisma.checkConnection).toBe("function");
    expect(typeof prisma.$queryRaw).toBe("function");
  });

  it("delegates health check query through PrismaClient.$queryRaw", async () => {
    const queryRawSpy = jest
      .spyOn(prisma, "$queryRaw")
      .mockResolvedValueOnce([{ "?column?": 1 }]);

    await expect(prisma.checkConnection()).resolves.toBeUndefined();
    expect(queryRawSpy).toHaveBeenCalledTimes(1);

    queryRawSpy.mockRestore();
  });

  if (process.env.RUN_DB_INTEGRATION === "true") {
    it("executes SELECT 1 against a live PostgreSQL instance", async () => {
      await expect(prisma.checkConnection()).resolves.toBeUndefined();
    });
  }
});
