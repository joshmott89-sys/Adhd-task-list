// The bugs that made tasks vanish.
import { test, expect } from '@playwright/test';
import { open, saved, savedTitles, type, task, listOf, geminiSays, aiTask, GEMINI, WITH_KEY, KEY, putNotes, noteIds, useVersion } from './helpers.js';

test.beforeEach(({ request }) => useVersion(request));
const card = (page, title) => page.locator('#top-five-list li', { hasText: title });

test('Undo straight after a tick keeps the task', async ({ page }) => {
  await open(page, { state: listOf([task('Ring the school'), task('Pay the gas bill')]) });
  await card(page, 'Ring the school').getByRole('button', { name: 'Done:' }).click();
  await page.locator('#undo-action-btn').click();
  await page.waitForTimeout(900); // past the end of the stamp animation
  expect((await savedTitles(page)).sort()).toEqual(['Pay the gas bill', 'Ring the school']);
  await expect(card(page, 'Ring the school')).toBeVisible();
  expect((await saved(page)).completedWins).toEqual([]);
});

test('closing the app straight after a tick keeps it ticked', async ({ page }) => {
  await open(page, { state: listOf([task('Ring the school')]) });
  await card(page, 'Ring the school').getByRole('button', { name: 'Done:' }).click();
  await page.reload();
  const s = await saved(page);
  expect([s.tasks.length, s.completedWins.length]).toEqual([0, 1]);
});

test('Undo keeps tasks that arrived in the meantime', async ({ page }) => {
  await page.route(GEMINI, async r => { await new Promise(ok => setTimeout(ok, 1200)); r.fulfill(geminiSays([aiTask('Book the dentist')])); });
  await open(page, { state: listOf([task('Ring the school')]), store: WITH_KEY });
  await type(page, 'book the dentist');
  await card(page, 'Ring the school').getByRole('button', { name: 'Done:' }).click();
  await expect(card(page, 'Book the dentist')).toBeVisible();
  await page.locator('#undo-action-btn').click();
  expect((await savedTitles(page)).sort()).toEqual(['Book the dentist', 'Ring the school']);
});

test('closing the app while it sorts keeps every word', async ({ page }) => {
  let calls = 0;
  await page.route(GEMINI, r => (++calls === 1 ? undefined : r.fulfill(geminiSays([aiTask('Ring the plumber'), aiTask('Print the worksheets')]))));
  await open(page, { store: WITH_KEY });
  await type(page, 'ring the plumber and print the worksheets');
  await expect(page.locator('#sorting-line')).toBeVisible();
  expect((await saved(page)).pendingDumps[0].text).toBe('ring the plumber and print the worksheets');
  await page.reload();
  await expect(card(page, 'Ring the plumber')).toBeVisible();
  expect((await savedTitles(page)).length).toBe(2);
  expect((await saved(page)).pendingDumps).toEqual([]);
});

test('when the AI finds no task the words stay in the box', async ({ page }) => {
  await page.route(GEMINI, r => r.fulfill(geminiSays([])));
  await open(page, { store: WITH_KEY });
  await type(page, 'that thing about the hall');
  await expect(page.locator('#text-dump-input')).toHaveValue('that thing about the hall');
  await expect(page.locator('#notice-toast')).toContainText('Your words are still here');
  await page.reload();
  await page.locator('#open-text-drawer-btn').click();
  await expect(page.locator('#text-dump-input')).toHaveValue('that thing about the hall');
  await page.locator('#text-dump-input').press('End');
  await page.locator('#submit-dump-btn').click();
  await page.locator('#keep-as-one-btn').click();
  await expect(card(page, 'that thing about the hall')).toBeVisible();
});

test('half-typed words survive closing the app', async ({ page }) => {
  await open(page);
  await page.locator('#open-text-drawer-btn').click();
  await page.locator('#text-dump-input').pressSequentially('ask Priya about');
  await page.reload();
  await page.locator('#open-text-drawer-btn').click();
  await expect(page.locator('#text-dump-input')).toHaveValue('ask Priya about');
});

test('a voice note is saved before it is sorted, and sorted once', async ({ page }) => {
  let calls = 0;
  await page.route(GEMINI, r => (++calls === 1 ? undefined : r.fulfill(geminiSays([aiTask('Email the principal')]))));
  await open(page, { store: WITH_KEY });
  await page.locator('#mic-btn').click();
  await expect(page.locator('#live-box-title')).toHaveText('Recording');
  await page.waitForTimeout(2500);
  await page.locator('#stop-mic-early-btn').click();
  await expect.poll(() => calls).toBe(1);
  expect(await noteIds(page)).toHaveLength(1);
  await page.reload(); // closed mid-sort
  await expect(card(page, 'Email the principal')).toBeVisible();
  await expect.poll(async () => (await noteIds(page)).length).toBe(0);
  await page.reload();
  expect(await savedTitles(page)).toEqual(['Email the principal']);
});

test('closing the app while still recording keeps what was said', async ({ page }) => {
  await page.route(GEMINI, r => r.fulfill(geminiSays([aiTask('Email the principal')])));
  await open(page, { store: WITH_KEY });
  await page.locator('#mic-btn').click();
  await page.waitForTimeout(6500);
  await page.reload();
  await expect(card(page, 'Email the principal')).toBeVisible({ timeout: 25000 });
});

test('a cancelled recording leaves nothing behind', async ({ page }) => {
  await open(page, { store: WITH_KEY });
  await page.locator('#mic-btn').click();
  await page.waitForTimeout(6000);
  await page.locator('#cancel-mic-btn').click();
  await expect.poll(async () => (await noteIds(page)).length).toBe(0);
});

test('one unreadable voice note does not block the next', async ({ page }) => {
  await page.route(GEMINI, r => (r.request().postData().includes(Buffer.from('BROKEN').toString('base64'))
    ? r.fulfill({ status: 400, json: { error: { message: 'Request contains an invalid argument.' } } })
    : r.fulfill(geminiSays([aiTask('Email the principal')]))));
  await open(page);
  await putNotes(page, [{ id: 1, body: 'BROKEN' }, { id: 2, body: 'a good one' }]);
  await page.evaluate(k => localStorage.setItem('focusfive_gemini_key', k), WITH_KEY.focusfive_gemini_key);
  await page.reload();
  await expect(card(page, 'Email the principal')).toBeVisible();
  await page.reload();
  await page.waitForTimeout(600);
  expect(await noteIds(page)).toEqual([1]); // still there for the person to retry or delete
  await expect(page.locator('#voice-pending-strip')).toContainText('could not be read');
  page.once('dialog', d => d.accept());
  await page.locator('#voice-pending-discard-btn').click();
  await expect(page.locator('#voice-pending-strip')).toBeHidden();
});

test('a double tap on the red button makes one recording', async ({ page }) => {
  await open(page, { store: WITH_KEY });
  await page.evaluate(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.mics = 0;
    navigator.mediaDevices.getUserMedia = (...a) => { window.mics++; return real(...a); };
    document.getElementById('mic-btn').click();
    document.getElementById('mic-btn').click();
  });
  await expect(page.locator('#live-box-title')).toHaveText('Recording');
  expect(await page.evaluate(() => window.mics)).toBe(1);
  await page.locator('#cancel-mic-btn').click();
});

test('with a full phone, words and recordings wait instead of vanishing', async ({ page }) => {
  await page.route(GEMINI, r => r.fulfill(geminiSays([aiTask('Email the principal')])));
  await open(page);
  await putNotes(page, [{ id: 5, body: 'a good one' }]);
  await page.evaluate(k => localStorage.setItem('focusfive_gemini_key', k), WITH_KEY.focusfive_gemini_key);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('roomAgain')) return;
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k.startsWith('focusfive_grandline')) throw new Error('full'); return real.call(this, k, v); };
  });
  await page.reload();
  await expect(page.locator('#notice-toast')).toContainText('out of space');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(600);
  expect(await noteIds(page)).toEqual([5]);
  await type(page, 'buy milk');
  await expect(page.locator('#text-dump-input')).toHaveValue('buy milk'); // still in the box
  await page.evaluate(() => sessionStorage.setItem('roomAgain', '1'));
  await page.reload();
  await expect(card(page, 'Email the principal')).toBeVisible();
});

test('two open windows never overwrite each other', async ({ page, context }) => {
  await open(page, { state: listOf([task('Ring the school')]) });
  const other = await context.newPage();
  await other.goto('/');
  await type(other, 'buy milk');
  await expect(card(page, 'Buy milk')).toBeVisible(); // shows up here by itself
  await type(page, 'fix the gate');
  await other.waitForTimeout(300);
  await type(other, 'water the plants');
  await expect.poll(() => savedTitles(page)).toEqual(['Ring the school', 'Buy milk', 'Fix the gate', 'Water the plants']);
});

test('a damaged save brings back the last good list', async ({ page }) => {
  await open(page, { state: listOf([task('Ring the school'), task('Pay the gas bill')]) });
  await page.evaluate(key => localStorage.setItem(key, localStorage.getItem(key).slice(0, 90)), KEY);
  await page.reload();
  await expect(card(page, 'Ring the school')).toBeVisible();
  await expect(page.locator('#notice-toast')).toContainText('last good copy');
});
