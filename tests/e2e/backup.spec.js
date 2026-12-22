// Saving a backup always gives a clear answer.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { open, saved, task, listOf, useVersion, OLD_VERSION, BACKUP_FIX } from './helpers.js';

test.beforeEach(({ request }) => useVersion(request));

// Chrome on Android: canShare() says yes to a .json file, then share() turns it down.
const likeAndroid = page => page.addInitScript(() => {
  navigator.canShare = () => true;
  navigator.share = async () => { throw new DOMException('Permission denied', 'NotAllowedError'); };
});
const likeIphone = (page, share) => page.addInitScript(share => {
  Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' });
  navigator.canShare = () => true;
  navigator.share = async () => { if (share !== 'ok') throw new DOMException('x', share); };
}, share);
const tapSave = async page => { await page.locator('#gear-menu-btn').click(); await page.locator('#backup-save-btn').click(); };
const status = page => page.locator('#backup-status-line');
const notice = page => page.locator('#notice-toast');
const LIST = () => listOf([task('Ring the school')]);

test('the version live on 3 December saves nothing on Android and says nothing', async ({ page, request }) => {
  await useVersion(request, OLD_VERSION);
  await likeAndroid(page);
  await open(page, { state: LIST() });
  let files = 0;
  page.on('download', () => files++);
  await tapSave(page);
  await page.waitForTimeout(800);
  expect(files).toBe(0);
  await expect(status(page)).toHaveText('No backup yet.');
  await expect(notice(page)).toBeHidden();
});

for (const [name, ref] of [['this version', ''], ['small fix', BACKUP_FIX]]) {
  test(`${name}: on Android the backup downloads, says where it went, and can be restored`, async ({ page, request }) => {
  await useVersion(request, ref);
  await likeAndroid(page);
  await open(page, { state: LIST(), store: { focusfive_gemini_key: 'secret-key-secret-key' } });
  const [file] = await Promise.all([page.waitForEvent('download'), tapSave(page)]);
  expect(file.suggestedFilename()).toBe('FocusFive-backup.json');
  await expect(notice(page)).toHaveText('Backup sent to Downloads on your phone. Look for FocusFive-backup.');
  await expect(status(page)).toContainText('Last backup:');
  const path = await file.path();
  const text = fs.readFileSync(path, 'utf8');
  expect(JSON.parse(text).state.tasks[0].title).toBe('Ring the school');
  expect(text).not.toContain('secret-key');

  await page.locator('#close-gear-btn').click();
  await page.locator('#top-five-list button').first().click();
  await expect.poll(async () => (await saved(page)).tasks.length).toBe(0);
  await page.locator('#backup-file-input').setInputFiles({ name: 'FocusFive-backup.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await page.locator('#restore-modal-yes').click();
  expect((await saved(page)).tasks[0].title).toBe('Ring the school');
});

for (const [what, share, message, backedUp] of [
  ['sent', 'ok', 'Backup sent to the place you picked', true],
  ['cancelled', 'AbortError', 'No backup made', false],
  ['failed', 'NotAllowedError', 'The backup did not work', false]
]) {
  test(`${name}: on iPhone, a ${what} backup says so`, async ({ page, request }) => {
    await useVersion(request, ref);
    await likeIphone(page, share);
    await open(page, { state: LIST() });
    await tapSave(page);
    await expect(notice(page)).toContainText(message);
    await expect(status(page)).toContainText(backedUp ? 'Last backup:' : 'No backup yet.');
  });
}

}

test('the monthly prompt gives the same message and closes', async ({ page }) => {
  await likeAndroid(page);
  await page.clock.install({ time: new Date('2026-12-30T10:00:00+08:00') });
  await open(page, { state: LIST() });
  await page.clock.runFor(2000);
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#backup-modal-yes').click()]);
  expect(file.suggestedFilename()).toBe('FocusFive-backup.json');
  await expect(page.locator('#backup-modal')).toBeHidden();
  await expect(notice(page)).toContainText('Backup sent to Downloads');
});

test('pictures', async ({ page, request }) => {
  await likeAndroid(page);
  await page.clock.install({ time: new Date('2026-12-22T10:00:00+08:00') });
  const now = new Date('2026-12-22T10:00:00+08:00').getTime();
  const list = listOf([task('Ring Mrs Okafor about the excursion', { context: 'Parent waiting', needs_urgent_nudge: true }, 0, now), task('Plan the Year 9 poetry unit', { context: 'Term 1' }, 0, now), task('Buy cat food', {}, 0, now)]);
  for (const [ref, name] of [[OLD_VERSION, 'before'], [BACKUP_FIX, 'fix'], ['', 'after']]) {
    await useVersion(request, ref);
    await open(page, { state: list });
    await page.waitForTimeout(1500);
    await tapSave(page);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `shots/${name}-backup.jpg`, type: 'jpeg', quality: 80 });
  }
});
