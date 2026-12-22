import { defineConfig, devices } from '@playwright/test';

// Another checkout of this app may already be serving on the default port.
const port = process.env['E2E_PORT'] || '4200';
const appUrl = `http://localhost:${port}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: process.env['CI'] ? 1 : undefined,
  reporter: 'html',
  timeout: 60_000,
  globalSetup: './e2e/global-setup.ts',
  webServer: { command: `npm start -- --port ${port}`, url: appUrl, reuseExistingServer: true },
  use: {
    baseURL: appUrl,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 5'], viewport: { width: 375, height: 812 } },
    },
  ],
});
