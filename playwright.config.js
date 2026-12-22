import { defineConfig, devices } from '@playwright/test';

// Pixel-sized Chromium, in the time zone the app is used in.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 40_000,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    ...devices['Pixel 7'],
    locale: 'en-AU',
    timezoneId: 'Australia/Perth',
    baseURL: 'http://localhost:4173'
  },
  webServer: { command: 'node tests/server.js', url: 'http://localhost:4173/__up', reuseExistingServer: true }
});
