import "dotenv/config";
import app from "./app";
import { Pool } from "pg";

const PORT = process.env.PORT || 3000;

const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || "paylink",
  user: process.env.DB_USER || "paylink",
  password: process.env.DB_PASSWORD || "paylink",
});

async function startServer() {
  try {
    await pool.query("SELECT 1");

    console.log("Database connection successful");

    app.listen(PORT, () => {
      console.log(`PayLink API running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start PayLink:", error);
    process.exit(1);
  }
}

startServer();