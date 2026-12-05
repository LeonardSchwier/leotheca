import { defineConfig, devices } from "@playwright/test";

const isCi = Boolean(process.env.CI);

const explicitPort =
  process.env.E2E_PORT !== undefined && process.env.E2E_PORT !== "";
if (!explicitPort) process.env.E2E_PORT = String(4200 + (process.pid % 2000));
const PORT = Number(process.env.E2E_PORT);

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: isCi,
  retries: 0,
  workers: isCi ? 2 : undefined,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
  ],
  outputDir: "test-results",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1280, height: 800 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "en-US",
    timezoneId: "UTC",
    reducedMotion: "reduce",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
  webServer: {
    command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    cwd: "../..",
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: explicitPort && !isCi,
    timeout: 240_000,
  },
});
