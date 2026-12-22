process.env.TZ = 'Australia/Perth'; // dates made by the tests match the phone
import { defineConfig, devices } from '@playwright/test';

// Pixel-sized Chromium, in the time zone the app is used in.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 40_000,
  retries: 0,
  workers: 1, // the test server holds one version of the app at a time
  fullyParallel: false,
  reporter: [['list'], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    ...devices['Pixel 7'],
    locale: 'en-AU',
    timezoneId: 'Australia/Perth',
    deviceScaleFactor: 2,
    baseURL: 'http://localhost:4173',
    permissions: ['microphone'],
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }
  },
  webServer: { command: 'node tests/server.js', url: 'http://localhost:4173/__up', reuseExistingServer: true }
});
