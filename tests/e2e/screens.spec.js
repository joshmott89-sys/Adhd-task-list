// Pictures of the live version and this one, with the same list on the same day.
import { test } from '@playwright/test';
import { OLD_VERSION, open, task, listOf, useVersion } from './helpers.js';

const NOW = new Date('2026-12-22T10:00:00+08:00').getTime();
const iso = (d, h, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const t = (title, over, age) => task(title, over, age, NOW);
const list = () => listOf([
  t('Ring Mrs Okafor about the excursion', { context: 'Parent waiting', needs_urgent_nudge: true, base_urgency_score: 82, duration_mins: 5 }),
  t('Order the new whiteboard markers', { context: 'Before term starts', base_urgency_score: 58 }, 4),
  t('Dentist appointment', { context: 'Bring the referral', due_datetime: iso(24, 15), base_urgency_score: 60 }),
  t('Renew the library card', { context: 'Whenever', base_urgency_score: 30 }, 6),
  t('Plan the Year 9 poetry unit', { context: 'Term 1', base_urgency_score: 62 }),
  t('Tidy the garage shelves', { base_urgency_score: 45 }),
  t('Buy cat food', { context: 'Quick job', duration_mins: 4, base_urgency_score: 44 }),
  t('Book the car service', { base_urgency_score: 48, snoozed_until: NOW + 2 * 86400000 })
]);
const shot = (page, name) => page.screenshot({ path: `shots/${name}.jpg`, type: 'jpeg', quality: 80 });
test.afterEach(({ request }) => useVersion(request));

test('pictures', async ({ page, request }) => {
  await page.clock.install({ time: NOW });
  await useVersion(request, OLD_VERSION);
  await open(page, { state: list() });
  await page.waitForTimeout(2500);
  await shot(page, 'before-home');
  await page.locator('#open-text-drawer-btn').click();
  await page.waitForTimeout(400);
  await shot(page, 'before-type');
  await page.locator('#close-text-drawer-btn').click();
  await page.locator('#toggle-hop-btn').click();
  await page.waitForTimeout(800);
  await shot(page, 'before-quick');
  await page.locator('#toggle-hop-btn').click();
  await page.locator('#gear-menu-btn').click();
  await page.waitForTimeout(300);
  await shot(page, 'before-settings');

  await useVersion(request);
  await page.goto('/');
  await page.waitForTimeout(1200);
  await shot(page, 'after-home');
  await page.locator('#open-text-drawer-btn').click();
  await page.waitForTimeout(400);
  await shot(page, 'after-type');
  await page.locator('#close-text-drawer-btn').click();
  await page.locator('#toggle-hop-btn').click();
  await page.waitForTimeout(800);
  await shot(page, 'after-quick');
  await page.locator('#toggle-hop-btn').click();
  await page.locator('#gear-menu-btn').click();
  await page.waitForTimeout(300);
  await shot(page, 'after-settings');
  await page.locator('#close-gear-btn').click();
  await page.locator('#open-all-btn').click();
  await page.waitForTimeout(300);
  await shot(page, 'after-all');
  await page.getByRole('button', { name: 'Change: Dentist appointment' }).last().click();
  await page.waitForTimeout(300);
  await shot(page, 'after-edit');
  await page.goBack();
  await page.goBack();
  await page.locator('#theme-toggle-btn').click();
  await page.locator('#top-five-list .tick-btn').first().click();
  await page.waitForTimeout(250);
  await shot(page, 'after-dark-done');
  await page.waitForTimeout(900);
  await page.locator('#open-wins-btn').click();
  await page.waitForTimeout(300);
  await shot(page, 'after-dark-wins');
});
