import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './portal/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: {
    baseURL: 'http://127.0.0.1:5050',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'desktop-functional',
      testMatch: /portal\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'downloads-functional',
      testMatch: /downloads\.spec\.ts/,
      dependencies: ['desktop-functional'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'desktop-a11y',
      testMatch: /a11y-layout\.spec\.ts/,
      dependencies: ['downloads-functional'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile-a11y',
      testMatch: /a11y-layout\.spec\.ts/,
      dependencies: ['downloads-functional'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 800 } },
    },
  ],
});
