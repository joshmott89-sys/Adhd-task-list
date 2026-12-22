// The survey: when it asks, what it keeps, and that nothing leaves the phone until it is sent.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { open, saved, task, listOf, comeBack, useVersion, WITH_KEY } from './helpers.js';
import { SURVEY } from '../../js/survey-questions.js';

test.use({ serviceWorkers: 'block' });
const NOW = new Date('2026-12-22T10:00:00+08:00').getTime();
const DAY = 86400000;
const KEPT = 'focusfive_survey';
const Q = SURVEY.questions;
const FIRST = Q.findIndex(q => q.kind === 'one');
const list = () => listOf([task('Ring the school', {}, 0, NOW), task('Buy cat food', { duration_mins: 3 }, 0, NOW)]);
const YESTERDAY = JSON.stringify({ id: SURVEY.id, firstSeen: NOW - DAY, invites: 0, nextInvite: 0, answers: {}, sentAt: null });
const survey = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEPT);
const popup = page => page.locator('#survey-invite');

test.beforeEach(async ({ page, request }) => {
  await useVersion(request);
  await page.clock.install({ time: NOW });
});
const start = (page, store = {}) => open(page, { state: list(), store: { [KEPT]: YESTERDAY, ...store } });
const fakeShare = page => page.addInitScript(() => {
  window.sentOut = [];
  navigator.share = async data => {
    if (window.shareFails) throw Object.assign(new Error('no'), { name: window.shareFails });
    window.sentOut.push(data);
  };
  navigator.canShare = () => true;
});
async function answerAll(page) {
  for (const q of Q) {
    await expect(page.locator('#survey-ask')).toHaveText(q.ask);
    if (q.kind === 'words') await page.locator('#survey-choices textarea').fill('Make the buttons bigger');
    else await page.locator('.survey-choice').first().click();
    if (q.kind === 'one') await page.clock.runFor(400); // moves on by itself
    else await page.locator('#survey-next-btn').click();
  }
  await expect(page.locator('#survey-send-btn')).toBeVisible();
}

test('it does not ask on the first day, and asks at a quiet moment on the next', async ({ page }) => {
  await open(page, { state: list() });
  await page.clock.runFor(60_000);
  await expect(popup(page)).toBeHidden();
  await page.clock.setSystemTime(NOW + DAY);
  await comeBack(page);
  await page.clock.runFor(3000);
  await expect(popup(page)).toBeHidden();
  await page.clock.runFor(3000);
  await expect(popup(page)).toBeVisible();
});

test('it waits while he is typing, talking, in a screen or in quick jobs', async ({ page }) => {
  await start(page);
  await page.locator('#open-text-drawer-btn').click();
  await page.clock.runFor(20_000);
  await expect(popup(page)).toBeHidden();
  await page.locator('#close-text-drawer-btn').click();
  await page.locator('#open-all-btn').click();
  await page.clock.runFor(20_000);
  await expect(popup(page)).toBeHidden();
  await page.locator('#all-close-btn').click();
  await expect(page.locator('#all-sheet')).toBeHidden();
  await page.locator('#toggle-hop-btn').click();
  await page.clock.runFor(20_000);
  await expect(popup(page)).toBeHidden();
  await page.locator('#toggle-hop-btn').click();
  await page.locator('#gear-menu-btn').click();
  await page.clock.runFor(20_000);
  await expect(popup(page)).toBeHidden();
  await page.locator('#close-gear-btn').click();
  await page.clock.runFor(6000);
  await expect(popup(page)).toBeVisible();
});

test('it never appears while a voice note is being recorded', async ({ page }) => {
  await start(page, WITH_KEY);
  await page.locator('#mic-btn').click();
  await expect(page.locator('#live-box-title')).toHaveText('Recording');
  await page.clock.runFor(20_000);
  await expect(popup(page)).toBeHidden();
  await page.locator('#cancel-mic-btn').click();
});

test('on a backup day the backup asks and the survey stays away', async ({ page }) => {
  await page.clock.setSystemTime(new Date('2026-12-30T10:00:00+08:00'));
  await start(page);
  await page.clock.runFor(3000);
  await expect(page.locator('#backup-modal')).toBeVisible();
  await page.locator('#backup-modal-later').click();
  await page.clock.runFor(30_000);
  await expect(popup(page)).toBeHidden();
});

test('Later asks once more, three days on; No thanks never asks again', async ({ page }) => {
  await start(page);
  await page.clock.runFor(6000);
  await page.locator('#survey-invite-later').click();
  await page.clock.runFor(30_000);
  await expect(popup(page)).toBeHidden();
  await page.clock.setSystemTime(NOW + 3 * DAY);
  await comeBack(page);
  await page.clock.runFor(6000);
  await page.locator('#survey-invite-no').click();
  await page.clock.setSystemTime(NOW + 5 * DAY);
  await comeBack(page);
  await page.clock.runFor(30_000);
  await expect(popup(page)).toBeHidden();
  await page.locator('#gear-menu-btn').click();
  await expect(page.locator('#survey-open-btn')).toBeVisible();
});

test('answers survive the Back gesture and a restart, and the place is kept', async ({ page }) => {
  await start(page);
  await page.clock.runFor(6000);
  await page.locator('#survey-invite-yes').click();
  for (let i = 0; i < FIRST; i++) await page.locator('#survey-next-btn').click();
  await page.locator('.survey-choice').nth(1).click();
  await page.clock.runFor(400);
  await expect(page.locator('#survey-ask')).toHaveText(Q[FIRST + 1].ask);
  await page.goBack();
  await expect(page.locator('#survey-sheet')).toBeHidden();
  await expect(page.locator('#top-five-list li')).toHaveCount(2);
  await page.reload();
  await page.locator('#gear-menu-btn').click();
  await page.locator('#survey-open-btn').click();
  await expect(page.locator('#survey-place')).toHaveText(`${FIRST + 2} of ${Q.length}`);
  await page.locator('#survey-back-btn').click();
  await expect(page.locator('.survey-choice input').nth(1)).toBeChecked();
});

test('nothing is sent until he sends it, and then exactly what he saw', async ({ page }) => {
  const outside = [];
  page.on('request', r => { if (!r.url().startsWith('http://localhost:4173')) outside.push(r.url()); });
  await fakeShare(page);
  await start(page);
  const before = await saved(page);
  await page.clock.runFor(6000);
  await page.locator('#survey-invite-yes').click();
  await answerAll(page);
  expect(await page.evaluate(() => window.sentOut)).toEqual([]);
  const shown = await page.locator('#survey-answers').innerText();

  await page.evaluate(() => { window.shareFails = 'AbortError'; }); // backs out of the share screen
  await page.locator('#survey-send-btn').click();
  await expect(page.locator('#survey-send-btn')).toBeVisible();
  expect((await survey(page)).sentAt).toBeNull();

  await page.evaluate(() => { window.shareFails = null; });
  await page.locator('#survey-send-btn').click();
  await expect(page.locator('#survey-thanks')).toBeVisible();
  const [{ text, ...rest }] = await page.evaluate(() => window.sentOut);
  expect(rest).toEqual({});
  const lines = t => t.split('\n').map(l => l.trim()).filter(Boolean);
  expect(lines(text)).toEqual(['My FocusFive answers', ...lines(shown)]);
  await page.locator('#survey-done-btn').click();
  await expect(page.locator('#survey-sheet')).toBeHidden();
  expect(outside).toEqual([]);
  expect(await saved(page)).toEqual(before);

  await page.clock.setSystemTime(NOW + 10 * DAY);
  await page.evaluate(() => localStorage.setItem('focusfive_backup_meta', JSON.stringify({ lastBackupAt: Date.now() - 2 * 86400000 })));
  await comeBack(page);
  await page.clock.runFor(30_000);
  await expect(popup(page)).toBeHidden();
});

test('changing one answer from the last screen comes straight back to it', async ({ page }) => {
  await start(page);
  await page.clock.runFor(6000);
  await page.locator('#survey-invite-yes').click();
  await answerAll(page);
  await page.locator('.survey-answer').nth(FIRST).click();
  await page.locator('.survey-choice').nth(1).click();
  await page.clock.runFor(400);
  await expect(page.locator('.survey-answer').nth(FIRST)).toContainText(Q[FIRST].options[1]);
});

test('with a keyboard, arrows only choose and Next moves on', async ({ page }) => {
  await start(page);
  await page.clock.runFor(6000);
  await page.locator('#survey-invite-yes').click();
  await page.locator('.survey-choice input').first().focus();
  await page.keyboard.press('ArrowDown');
  await page.clock.runFor(1000);
  await expect(page.locator('#survey-ask')).toHaveText(Q[0].ask);
  await page.getByRole('button', { name: 'Next', exact: true }).press('Enter');
  await expect(page.locator('#survey-ask')).toHaveText(Q[1].ask);
});

test('a question for up to two stops at two', async ({ page }) => {
  await start(page);
  await page.clock.runFor(6000);
  await page.locator('#survey-invite-yes').click();
  const at = Q.findIndex(q => q.kind === 'few');
  for (let i = 0; i < at; i++) await page.locator('#survey-next-btn').click();
  for (const i of [0, 1]) await page.locator('.survey-choice').nth(i).click();
  await expect(page.locator('.survey-choice input').nth(2)).toBeDisabled();
  await page.locator('.survey-choice').nth(0).click();
  await expect(page.locator('.survey-choice input').nth(2)).toBeEnabled();
  expect((await survey(page)).answers[Q[at].id]).toEqual([Q[at].options[1]]);
});

test('skipping everything ends kindly and leaves nothing to send', async ({ page }) => {
  await start(page);
  await page.clock.runFor(6000);
  await page.locator('#survey-invite-yes').click();
  for (const _ of Q) await page.getByRole('button', { name: 'Skip this one' }).click();
  await expect(page.locator('#survey-end-title')).toHaveText('Nothing to send');
  await expect(page.locator('#survey-send-btn')).toBeHidden();
});

test('answers can be deleted, and never go into a backup file', async ({ page }) => {
  await fakeShare(page);
  await start(page);
  await page.locator('#gear-menu-btn').click();
  await page.locator('#survey-open-btn').click();
  await answerAll(page);
  await page.locator('#survey-close-btn').click();
  await page.locator('#gear-menu-btn').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#backup-save-btn').click()]);
  const backup = fs.readFileSync(await file.path(), 'utf8');
  expect(backup).toContain('Ring the school');
  expect(backup).not.toContain('Make the buttons bigger');
  await page.locator('#survey-open-btn').click();
  page.on('dialog', d => d.accept());
  await page.locator('#survey-delete-btn').click();
  await expect(page.locator('#survey-sheet')).toBeHidden();
  expect((await survey(page)).answers).toEqual({});
  expect((await saved(page)).tasks.length).toBe(2);
});

test('it fits the screen, with big buttons and Next in reach', async ({ page }) => {
  await start(page);
  await page.clock.runFor(6000);
  const small = () => page.evaluate(() => [...document.querySelectorAll('button, .survey-choice')].filter(b => b.checkVisibility({ visibilityProperty: true })).map(b => [b.textContent.trim(), b.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5 || r.width < 43.5).map(([t]) => t));
  const wide = () => page.evaluate(() => document.getElementById('survey-sheet').scrollWidth > innerWidth || document.documentElement.scrollWidth > innerWidth);
  expect(await small()).toEqual([]);
  await page.locator('#survey-invite-yes').click();
  for (const q of Q) {
    expect([q.id, await small(), await wide()]).toEqual([q.id, [], false]);
    // Next is on screen without scrolling.
    expect((await page.locator('#survey-next-btn').boundingBox()).y).toBeLessThan(page.viewportSize().height - 40);
    await page.locator('#survey-next-btn').click();
  }
});
