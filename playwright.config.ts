import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// Load .env.local so the smoke test can tell whether OPENAI_API_KEY is set.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// E2E_URL points the test at a server that's already running (a dev server or a deployment).
const external = process.env.E2E_URL;

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  use: {
    baseURL: external ?? "http://localhost:3000",
    // Uses the locally installed Chrome rather than downloading Playwright's browser build.
    channel: "chrome",
    viewport: { width: 1400, height: 900 },
  },
  webServer: external
    ? undefined
    : { command: "pnpm dev", url: "http://localhost:3000/api/health", reuseExistingServer: true, timeout: 120_000 },
});
