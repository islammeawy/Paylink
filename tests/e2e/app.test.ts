import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { createApp } from "../../src/app";

describe("PayLink API", () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createApp();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("should return a healthy status", async () => {
    const response = await request(app.getHttpServer()).get("/health");

    expect(response.status).toBe(200);

    expect(response.body).toEqual({
      status: "OK",
      message: "API is healthy and running",
    });
  });
});