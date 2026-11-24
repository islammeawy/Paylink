import { config } from "dotenv";
import { resolve } from "node:path";

config({ path: resolve(__dirname, "../.env") });


const envName = process.env.NODE_ENV || "development";
const envFile = resolve(process.cwd(), `.env.${envName}.local`);
config({ path: envFile });

export const PORT = process.env.PORT || 3000;
export const NODE_ENV = process.env.NODE_ENV || envName;