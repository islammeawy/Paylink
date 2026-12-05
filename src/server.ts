import "dotenv/config";
import "reflect-metadata";
import { Pool } from "pg";
import { createApp } from "./app";

const PORT = Number(process.env.PORT || 3000);

const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || "paylink",
  user: process.env.DB_USER || "paylink",
  password: process.env.DB_PASSWORD || "paylink",
});

async function bootstrap() {
  try {
    await pool.query("SELECT 1");
    console.log("Database connection successful");

    const app = await createApp();
    await app.listen(PORT);

    console.log(`PayLink API running on port ${PORT}`);
  } catch (error) {
    console.error("Failed to start PayLink:", error);
    await pool.end();
    process.exit(1);
  }
}

bootstrap();