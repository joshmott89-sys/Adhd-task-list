// The friend's phone: the version that is live today, then this one at the same address.
import { test, expect } from '@playwright/test';
import { OLD_VERSION, KEY, DAY, savedTitles, saved, useVersion, putNotes, noteIds } from './helpers.js';

test.afterEach(({ request }) => useVersion(request));

test('an update keeps the list, wins, settings, AI key and waiting voice notes, and can be rolled back', async ({ page, request }) => {
  await useVersion(request, OLD_VERSION);
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('focusfive_voice_setup_skipped', '1'));
  // Make the list with the old app itself, not by hand.
  for (const words of ['Ring the plumber tomorrow 9am', 'Print the worksheets', 'Buy cat food', 'Fix the gate', 'Email the office', 'Sort the garage', 'Book the car service']) {
    await page.locator('#open-text-drawer-btn').click();
    await page.locator('#text-dump-input').fill(words);
    await page.locator('#submit-dump-btn').click();
    await page.waitForTimeout(150);
  }
  await page.locator('#top-five-list button').first().click();
  await page.waitForTimeout(800);
  await page.locator('#theme-toggle-btn').click();
  await page.evaluate(DAY => {
    localStorage.setItem('focusfive_context', 'Period 1 starts 8:50');
    localStorage.setItem('focusfive_backup_meta', JSON.stringify({ lastBackupAt: Date.now() - DAY }));
  }, DAY);
  await putNotes(page, [{ id: 7, body: 'an old waiting note' }]);
  const before = await saved(page);
  expect([before.tasks.length, before.completedWins.length, before.darkMode]).toEqual([6, 1, true]);
  await page.evaluate(() => localStorage.setItem('focusfive_gemini_key', 'k'.repeat(39)));
  await page.route(/googleapis\.com\/v1beta/, r => r.abort());

  await useVersion(request); // the update is published
  await page.goto('/');
  await expect(page.locator('#open-all-btn')).toBeVisible();
  const after = await saved(page);
  expect(after.tasks).toEqual(before.tasks);
  expect(after.completedWins).toEqual(before.completedWins);
  expect(after.darkMode).toBe(true);
  expect(await page.evaluate(() => [localStorage.focusfive_gemini_key, localStorage.focusfive_context].join('|'))).toBe('k'.repeat(39) + '|Period 1 starts 8:50');
  expect(await noteIds(page)).toEqual([7]);
  await expect(page.locator('#voice-status-line')).toHaveText('Voice is ready.');
  await page.locator('#open-all-btn').click();
  await expect(page.locator('#all-groups li')).toHaveCount(6);
  await page.locator('#all-close-btn').click();

  // If the update had to be taken back, the old app can still read the list.
  await page.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); });
  await useVersion(request, OLD_VERSION);
  await page.goto('/');
  await expect(page.locator('#top-five-list li')).toHaveCount(5);
  expect((await savedTitles(page)).length).toBe(6);
});

test('a later version is picked up by itself the next time the app opens', async ({ page, request }) => {
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await request.get('/__next');
  await page.reload(); // opens instantly from the saved copy, and fetches the new one behind it
  await page.waitForFunction(async () => (await (await (await caches.open('focusfive-app')).match(new URL('styles.css', location.href).href))?.text() || '').includes('--next-version'));
  await page.reload();
  console.log('DEBUG', JSON.stringify(await page.evaluate(async () => { const t = await (await fetch('styles.css')).text(); const c = await (await (await caches.open('focusfive-app')).match(new URL('styles.css', location.href).href)).text(); return { ctl: Boolean(navigator.serviceWorker.controller), viaFetch: t.slice(-60), cached: c.slice(-60), rules: [...document.styleSheets].map(x => [x.href, x.cssRules.length, x.cssRules[x.cssRules.length - 1].cssText.slice(0, 80)]), time: performance.getEntriesByType('resource').filter(r => r.name.endsWith('.css')).map(r => [r.transferSize, r.workerStart, r.duration]) }; })));
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--next-version'))).toBe('1');
});
