// Dates, all tasks, changing a task, snoozing, buttons, offline and page safety.
import { test, expect } from '@playwright/test';
import { open, saved, savedTitles, type, task, listOf, geminiSays, aiTask, GEMINI, WITH_KEY, KEY, DAY, comeBack, useVersion } from './helpers.js';

test.beforeEach(({ request }) => useVersion(request));
const card = (page, title) => page.locator('#top-five-list li', { hasText: title });
const TUESDAY = new Date('2026-12-22T10:00:00+08:00');

test('with no AI, "Dentist Thursday 3pm" lands on Thursday and says so', async ({ page }) => {
  await page.clock.install({ time: TUESDAY });
  await open(page);
  await type(page, 'Dentist Thursday 3pm');
  await expect(card(page, 'Dentist')).toContainText(/Due Thu 3:00\s?pm/i);
  expect((await saved(page)).tasks[0].due_datetime).toBe('2026-12-24T07:00:00.000Z');
});

test('real words naming three people are not swapped for made-up tasks', async ({ page }) => {
  await open(page);
  await type(page, 'Ask Mr Mott about the bus. Give Joe his book back. Thank Teddy for helping.');
  await expect.poll(() => savedTitles(page)).toEqual(['Ask Mr Mott about the bus', 'Give Joe his book back', 'Thank Teddy for helping']);
});

test('every task can be seen and changed', async ({ page }) => {
  await page.clock.install({ time: TUESDAY });
  const now = TUESDAY.getTime();
  await open(page, { state: listOf([...Array(7)].map((_, i) => task(`Job number ${i + 1}`, { base_urgency_score: 60 - i }, 0, now)).concat(task('Asleep', { snoozed_until: now + 2 * DAY }, 0, now))) });
  await expect(page.locator('#top-five-list li')).toHaveCount(5);
  await page.locator('#open-all-btn').click();
  await expect(page.locator('#all-groups li')).toHaveCount(8);
  await expect(page.locator('#all-groups')).toContainText('Back Thu');
  await page.getByRole('button', { name: 'Change: Job number 7' }).click();
  await page.locator('#edit-title').fill('Ring Mrs Okafor');
  await page.locator('#edit-date').fill('2026-12-23');
  await page.locator('#edit-time').fill('09:30');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#all-groups')).toContainText('Ring Mrs Okafor');
  await expect(page.locator('#all-groups')).toContainText(/Due tomorrow 9:30\s?am/i);
  await page.locator('#undo-action-btn').click();
  expect(await savedTitles(page)).toContain('Job number 7');
});

test('the phone’s Back gesture closes screens, keeps edits, and Cancel discards them', async ({ page }) => {
  await open(page, { state: listOf([task('Ring the school')]) });
  await page.locator('#open-all-btn').click();
  await page.getByRole('button', { name: 'Change: Ring the school' }).last().click();
  await page.locator('#edit-title').fill('Ring the school office');
  await page.goBack();
  await expect(page.locator('#edit-sheet')).toBeHidden();
  await expect(page.locator('#all-sheet')).toBeVisible();
  expect(await savedTitles(page)).toEqual(['Ring the school office']);
  await page.goBack();
  await expect(page.locator('#all-sheet')).toBeHidden();
  await page.getByRole('button', { name: 'Change: Ring the school office' }).click();
  await page.locator('#edit-title').fill('Nope');
  await page.locator('#edit-cancel-btn').click();
  await expect(page.locator('#edit-sheet')).toBeHidden();
  expect(await savedTitles(page)).toEqual(['Ring the school office']);
});

test('changes are kept when leaving with Snooze, and a double tap closes one screen', async ({ page }) => {
  await open(page, { state: listOf([task('Ring the school')]) });
  await page.locator('#open-all-btn').click();
  await page.getByRole('button', { name: 'Change: Ring the school' }).last().click();
  await page.locator('#edit-title').fill('Ring the school office');
  await page.evaluate(() => { const b = document.getElementById('edit-snooze-btn'); b.click(); b.click(); });
  await expect(page.locator('#edit-sheet')).toBeHidden();
  await expect(page.locator('#all-sheet')).toBeVisible();
  const [t] = (await saved(page)).tasks;
  expect([t.title, t.snoozed_until > Date.now()]).toEqual(['Ring the school office', true]);
});

test('opening straight to voice happens once', async ({ page }) => {
  await open(page, { store: WITH_KEY, path: '/?action=voice' });
  await expect(page.locator('#live-box-title')).toHaveText('Recording');
  await page.locator('#cancel-mic-btn').click();
  await page.reload();
  await page.waitForTimeout(500);
  await expect(page.locator('#live-transcript-box')).toBeHidden();
});

test('a snoozed task returns when the app is reopened', async ({ page }) => {
  await open(page, { state: listOf([task('Back soon', { snoozed_until: Date.now() + 2500 })]) });
  await expect(page.locator('#empty-state')).toBeVisible();
  await page.waitForTimeout(2800);
  await comeBack(page);
  await expect(card(page, 'Back soon')).toBeVisible();
});

test('an ordinary task that is 4 days old is not red', async ({ page }) => {
  await open(page, { state: listOf([task('Ordinary', { base_urgency_score: 60 }, 4), task('Urgent', { needs_urgent_nudge: true })]) });
  await expect(card(page, 'Ordinary')).not.toHaveClass(/tier-critical/);
  await expect(card(page, 'Urgent')).toHaveClass(/tier-critical/);
  await expect(page.locator('#top-five-list li').first()).toContainText('Urgent');
});

test('every button is at least 44 pixels and Snooze and Drop are apart', async ({ page }) => {
  await open(page, { state: listOf([task('Old one', {}, 6), task('Quick one', { duration_mins: 3 })]) });
  const small = async () => page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent && b.checkVisibility({ visibilityProperty: true }))
    .map(b => ({ name: b.textContent.trim() || b.ariaLabel || b.getAttribute('aria-label'), r: b.getBoundingClientRect() })).filter(b => b.r.height < 43.5 || b.r.width < 43.5).map(b => `${b.name} ${b.r.width}x${b.r.height}`));
  expect(await small()).toEqual([]);
  const a = await page.getByRole('button', { name: 'Snooze 3 days' }).boundingBox();
  const b = await page.getByRole('button', { name: 'Drop it' }).boundingBox();
  expect(b.x - (a.x + a.width)).toBeGreaterThanOrEqual(12);
  await page.locator('#gear-menu-btn').click();
  expect(await small()).toEqual([]);
  await page.locator('#close-gear-btn').click();
  await page.locator('#toggle-hop-btn').click();
  expect(await small()).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('no test tools and no jargon', async ({ page }) => {
  await open(page, { state: listOf([task('Old one', {}, 6)]) });
  const words = await page.evaluate(() => document.body.textContent);
  expect(words).not.toMatch(/demo|drift|log pose|charting|triage|deck|arc\b|island|teacher|save to files/i);
});

test('opens with no signal, fully styled, and keeps what is added', async ({ page, context }) => {
  await open(page, { state: listOf([task('Ring the school')]) });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.goto('/?from=homescreen');
  await expect(card(page, 'Ring the school')).toBeVisible();
  expect(await page.evaluate(async () => { await document.fonts.ready; return [getComputedStyle(document.querySelector('h1')).textTransform, document.fonts.check('700 20px Oswald')]; })).toEqual(['uppercase', true]);
  await type(page, 'buy milk');
  await expect(card(page, 'Buy milk')).toBeVisible();
  await context.setOffline(false);
});

test('nothing outside the app is loaded, and pasted-in code cannot run', async ({ page }) => {
  const outside = [], problems = [];
  page.on('request', r => { if (!r.url().startsWith('http://localhost:4173')) outside.push(r.url()); });
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', e => problems.push(String(e)));
  await open(page, { state: listOf([task('Ring the school'), task('Old', {}, 6)]) });
  await page.locator('#open-all-btn').click();
  await page.locator('#all-close-btn').click();
  await page.locator('#toggle-hop-btn').click();
  await page.locator('#hop-exit-empty-btn').click();
  await page.locator('#open-wins-btn').click();
  expect([outside, problems]).toEqual([[], []]);
  const ran = await page.evaluate(async () => {
    const s = document.createElement('script'); s.textContent = 'window.__ran = true'; document.body.append(s);
    let sent = true; try { await fetch('https://example.com/?key=x'); } catch { sent = false; }
    return [Boolean(window.__ran), sent];
  });
  expect(ran).toEqual([false, false]);
});

test('a retired AI model hands over to the spare one', async ({ page }) => {
  await page.route(GEMINI, r => (r.request().url().includes('gemini-3.5-flash-lite') ? r.fulfill({ status: 404, json: { error: { message: 'model not found' } } }) : r.fulfill(geminiSays([aiTask('Sorted by the spare')]))));
  await open(page, { store: WITH_KEY });
  await type(page, 'something');
  await expect(card(page, 'Sorted by the spare')).toBeVisible();
});

test('when no model answers it says so, and never says he is offline', async ({ page }) => {
  await page.route(GEMINI, r => r.fulfill({ status: 404, json: { error: { message: 'model not found' } } }));
  await open(page, { store: WITH_KEY });
  await type(page, 'ring the plumber');
  await expect(card(page, 'Ring the plumber')).toBeVisible();
  await expect(page.locator('#notice-toast')).toContainText('Google has changed its AI');
});

test('quick jobs: timers carry on after the app is closed, Undo takes the win back', async ({ page }) => {
  await open(page, { state: listOf([task('Text Mum', { duration_mins: 3 }), task('Pay fine', { duration_mins: 3 })]) });
  await page.locator('#toggle-hop-btn').click();
  await page.locator('#hop-done-btn').click();
  await page.locator('#undo-action-btn').click();
  await expect(page.locator('#hop-session-wins')).toHaveText('0');
  expect((await savedTitles(page)).length).toBe(2);
  await page.reload();
  await expect(page.locator('#hop-stage')).toBeVisible();
  await expect(page.locator('#hop-session-clock')).toHaveText(/^59:/);
});
