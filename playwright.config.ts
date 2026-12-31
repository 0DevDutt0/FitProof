import { defineConfig, devices } from "@playwright/test";
import { APP_URL } from "./e2e/support/settings";

/** Build first (npm run build), then npm run test:e2e. */
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/support/stack.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // No retries: a test that only passes sometimes should be seen and fixed.
  retries: 0,
  workers: process.env.CI ? 2 : 4,
  timeout: 30_000,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: APP_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // Browser engines, not real devices. WebKit is the engine of Safari, but this
  // is not Safari itself.
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
