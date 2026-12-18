import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

const CROSS_MODULE_INTERNAL_REGEX =
  "^(\\.\\./){2,}(accounts-wallet|biller-catalog|payment-processing|biller-integration|fees-commissions|fraud-checks|notifications|reconciliation)/(domain|infrastructure|api|adapters)(/|$)";

const INFRA_PACKAGES = [
  "@nestjs/*",
  "pg",
  "pg/*",
  "prisma",
  "@prisma/*",
  "amqplib",
  "amqp-connection-manager",
  "kafkajs",
  "bullmq",
  "ioredis",
  "redis",
  "express",
  "axios",
  "node-fetch",
  "supertest",
  "dotenv",
  "rxjs",
];

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    files: ["src/modules/*/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: INFRA_PACKAGES,
              message:
                "Rule 1 (Domain Independence): Domain files must be pure TypeScript with zero framework, DB, broker, or HTTP imports.",
            },
            {
              group: [
                "../application",
                "../application/*",
                "**/application/**",
                "../infrastructure",
                "../infrastructure/*",
                "**/infrastructure/**",
                "../api",
                "../api/*",
                "**/api/**",
                "**/adapters/**",
              ],
              message:
                "Rule 1 (Domain Independence): Domain layer must not depend on application, infrastructure, adapters, or API layers.",
            },
            {
              regex:
                "^(\\.\\./){2,}(accounts-wallet|biller-catalog|payment-processing|biller-integration|fees-commissions|fraud-checks|notifications|reconciliation|infrastructure)(/|$)",
              message:
                "Rule 4 (Module Isolation): Domain files cannot import other modules or shared infrastructure directly.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/modules/*/application/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "pg",
                "pg/*",
                "prisma",
                "@prisma/*",
                "amqplib",
                "amqp-connection-manager",
                "kafkajs",
                "bullmq",
                "ioredis",
                "redis",
                "express",
                "axios",
                "node-fetch",
                "supertest",
              ],
              message:
                "Rule 3 (Infrastructure Implements Ports): Application use cases must depend on TypeScript port interfaces, not DB/broker/HTTP drivers.",
            },
            {
              group: [
                "../infrastructure",
                "../infrastructure/*",
                "**/infrastructure/**",
                "../api",
                "../api/*",
                "**/api/**",
                "**/adapters/**",
              ],
              message:
                "Rule 3 (Hexagonal Boundary): Application layer cannot import infrastructure, adapters, or API controllers.",
            },
            {
              regex: CROSS_MODULE_INTERNAL_REGEX,
              message:
                "Rule 4 (Module Ownership): Import another module only through its public module/application contract, never its internal layers.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/modules/*/api/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "pg",
                "pg/*",
                "prisma",
                "@prisma/*",
                "amqplib",
                "amqp-connection-manager",
                "kafkajs",
              ],
              message:
                "Rule 2 (Application Owns Use Cases): API controllers must delegate to application use cases, not DB/broker clients.",
            },
            {
              group: [
                "../infrastructure",
                "../infrastructure/*",
                "**/infrastructure/**",
              ],
              message:
                "Rule 2 (Hexagonal Boundary): API controllers must call application use cases rather than infrastructure directly.",
            },
            {
              regex: CROSS_MODULE_INTERNAL_REGEX,
              message:
                "Rule 4 (Module Ownership): API layer cannot reach into another module's internal layers.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/modules/biller-integration/ports/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [...INFRA_PACKAGES, "../adapters", "../adapters/**", "**/adapters/**"],
              message:
                "Rule 3 (Ports): Biller integration ports must stay framework-agnostic and independent of concrete adapters.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/shared/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/modules/**", "**/infrastructure/**"],
              message:
                "Shared kernel cannot depend on feature modules or infrastructure implementations.",
            },
            {
              regex: "^(\\.\\./)+((modules|infrastructure)(/|$))",
              message:
                "Shared kernel cannot import from modules or infrastructure.",
            },
          ],
        },
      ],
    },
  },
  {
    ignores: ["node_modules/**", "dist/**", "coverage/**", "web/**", "web/dist/**"],
  },
  {
    ignores: ["mock-billers/**/*.cjs"],
  },
);
