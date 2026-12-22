import { test } from '@playwright/test';
test('before', async ({ page, request }) => {
  await request.get('/__use/0122474ab1b462d0459cb63043e07fc966a0b561');
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'shots/probe.png' });
});
