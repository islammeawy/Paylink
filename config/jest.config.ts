import type { Config } from "jest";

const coverageThreshold: Config["coverageThreshold"] = {
  // Enforce 70% line coverage across the full source tree so domain ownership
  // does not make one student's individual files block every other module.
  global: {
    lines: 70,
  },
  "./src/shared/**/*.ts": {
    lines: 70,
  },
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
