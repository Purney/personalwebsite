import { defineConfig, devices } from "@playwright/test";

const sandbox = process.env.BOOKING_SANDBOX === 'true';
const baseURL = sandbox ? 'http://localhost:3000' : 'http://127.0.0.1:3000';

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: "html",
  use: { baseURL, trace: 'on-first-retry' },
  webServer: {
    command: sandbox ? 'npm run dev -- --hostname localhost' : 'npm run start',
    env: sandbox ? { NEXT_PUBLIC_NATIVE_BOOKING: 'true' } : {},
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
