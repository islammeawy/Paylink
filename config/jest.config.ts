import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Config } from "jest";

function hasDomainSourceFiles(modulesDir: string): boolean {
  if (!existsSync(modulesDir)) {
    return false;
  }

  for (const entry of readdirSync(modulesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const domainDir = join(modulesDir, entry.name, "domain");
    if (!existsSync(domainDir)) {
      continue;
    }
    const stack = [domainDir];
    while (stack.length > 0) {
      const current = stack.pop()!;
      for (const item of readdirSync(current, { withFileTypes: true })) {
        const fullPath = join(current, item.name);
        if (item.isDirectory()) {
          stack.push(fullPath);
        } else if (
          item.isFile() &&
          item.name.endsWith(".ts") &&
          !item.name.endsWith(".d.ts")
        ) {
          return true;
        }
      }
    }
  }

  return false;
}

const rootDir = resolve(__dirname, "..");
const modulesDir = join(rootDir, "src", "modules");

const coverageThreshold: Config["coverageThreshold"] = {
  // Jest's CoverageThreshold type requires `global`; domain & shared logic enforce >= 70% lines.
  global: {
    lines: 0,
  },
  "./src/shared/**/*.ts": {
    lines: 70,
  },
  ...(hasDomainSourceFiles(modulesDir)
    ? {
        "./src/modules/**/domain/**/*.ts": {
          lines: 70,
        },
      }
    : {}),
};

const config: Config = {
  rootDir: "..",
  preset: "ts-jest",
  testEnvironment: "node",
  testMatch: ["<rootDir>/tests/**/*.test.ts"],
  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/server.ts",
    "!src/**/*.port.ts",
    "!src/**/index.ts",
  ],
  coverageDirectory: "coverage",
  coverageThreshold,
};

export default config;
