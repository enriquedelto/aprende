import { defineConfig, devices } from "@playwright/test";
import { join } from "node:path";

/**
 * E2E against a disposable local instance: the production build of the web app on an embedded
 * database (PGlite) with simulated AI. Nothing to install and nothing shared is touched.
 *   pnpm --filter @aprende/web build && pnpm --filter @aprende/web e2e
 * To test another instance instead (for example the e2e compose on the server): E2E_BASE_URL=…
 * The suite is serial: the first test creates the only account and later ones build on it.
 */
const port = 8141;
const dataDir = join(__dirname, ".data", "e2e");
const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: external ?? `http://localhost:${port}`,
    locale: "es-ES",
    timezoneId: "Europe/Madrid",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
  webServer: external
    ? undefined
    : {
        command: `node e2e/prepare.mjs && pnpm start --port ${port}`,
        url: `http://localhost:${port}/api/health`,
        reuseExistingServer: false,
        timeout: 120_000,
        env: {
          // `pnpm e2e:pg` (scripts/test-pg.sh e2e) points this at a disposable real Postgres.
          DATABASE_URL: process.env.E2E_DATABASE_URL ?? `pglite:${dataDir}`,
          BETTER_AUTH_URL: `http://localhost:${port}`,
          BETTER_AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-0000",
          AI_BACKEND: "mock",
          // Any valid P-256 public key: the reminder prompt only shows when the server has one.
          VAPID_PUBLIC_KEY: "BPO4bZ4KhLzm6nKhL6SDuXebxBAvwWg7gLDZ463VR-aCGAvS254U47v7Hpn7109cypyWvrcGHGWThC_KqtgR_qY",
          MCP_TOKEN: "e2e-mcp-token-e2e-mcp-token-0000",
          UPLOADS_DIR: join(__dirname, ".data", "uploads"),
        },
      },
});
