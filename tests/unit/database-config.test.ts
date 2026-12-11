import { buildDatabaseUrl } from "../../src/infrastructure/database/prisma.service";

describe("buildDatabaseUrl", () => {
  it("returns DATABASE_URL directly when explicitly provided", () => {
    const url = buildDatabaseUrl({
      DATABASE_URL: "postgresql://custom:secret@db:5432/customdb?schema=public",
      DB_HOST: "ignored",
    } as NodeJS.ProcessEnv);

    expect(url).toBe("postgresql://custom:secret@db:5432/customdb?schema=public");
  });

  it("constructs a PostgreSQL connection URL from DB_* variables", () => {
    const url = buildDatabaseUrl({
      DB_HOST: "postgres",
      DB_PORT: "5433",
      DB_NAME: "paylink_test",
      DB_USER: "paylink_user",
      DB_PASSWORD: "p@ss/word",
    } as NodeJS.ProcessEnv);

    expect(url).toBe(
      "postgresql://paylink_user:p%40ss%2Fword@postgres:5433/paylink_test?schema=public",
    );
  });

  it("falls back to default local PayLink PostgreSQL settings", () => {
    const url = buildDatabaseUrl({} as NodeJS.ProcessEnv);

    expect(url).toBe(
      "postgresql://paylink:paylink@localhost:5432/paylink?schema=public",
    );
  });
});
