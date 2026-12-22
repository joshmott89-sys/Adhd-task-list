import { expect } from '@playwright/test';

export const OLD_VERSION = '0122474ab1b462d0459cb63043e07fc966a0b561'; // live from 3 December 2026
export const BACKUP_FIX = '4188307de53801cc2dc7ef95efd6d50c53c3d51b'; // that version plus the small backup fix
export const KEY = 'focusfive_grandline_v1';
export const DAY = 86400000;
export const GEMINI = /generativelanguage\.googleapis\.com/;

export const task = (title, over = {}, ageDays = 0, now = Date.now()) => ({
  id: 'tsk_' + title.toLowerCase().replace(/\W+/g, '_'), title, context: '', category: 'Admin', duration_mins: 15,
  emotional_score: 5, urgency_score: 5, life_score: 5, base_urgency_score: 50, due_datetime: null, needs_urgent_nudge: false,
  created_at: now - ageDays * DAY - 1000, last_interacted_at: now - ageDays * DAY - 1000, ...over
});
export const listOf = tasks => ({ tasks, completedWins: [], simDayOffset: 0, darkMode: false, dismissedReminders: [] });

// Puts a saved list and settings on the "phone" before the app first opens.
export async function open(page, { state, store = {}, path = '/' } = {}) {
  await page.addInitScript(([key, state, store]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('focusfive_voice_setup_skipped', '1');
    if (state) localStorage.setItem(key, JSON.stringify(state));
    for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
  }, [KEY, state, store]);
  await page.goto(path);
}
export const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
export const savedTitles = async page => (await saved(page)).tasks.map(t => t.title);
export const geminiSays = tasks => ({ status: 200, json: { candidates: [{ content: { parts: [{ text: JSON.stringify(tasks) }] } }] } });
export const aiTask = (title, over = {}) => ({ title, context: '', category: 'Admin', duration_mins: 10, emotional_score: 5, urgency_score: 5, life_score: 5, needs_urgent_nudge: false, ...over });
export const WITH_KEY = { focusfive_gemini_key: 'test-key-'.repeat(4) };

export async function type(page, words) {
  await page.locator('#open-text-drawer-btn').click();
  await page.locator('#text-dump-input').fill(words);
  await page.locator('#submit-dump-btn').click();
}
export async function comeBack(page) {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}
export async function useVersion(request, ref = '') { expect((await request.get('/__use/' + ref)).ok()).toBeTruthy(); }

export async function putNotes(page, notes) {
  await page.evaluate(notes => new Promise((done, fail) => {
    const req = indexedDB.open('focusfive_voice', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('pending', { keyPath: 'id' });
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('pending', 'readwrite');
      for (const n of notes) tx.objectStore('pending').put({ id: n.id, blob: new Blob([n.body], { type: 'audio/wav' }), type: 'audio/wav' });
      tx.oncomplete = () => { req.result.close(); done(); };
    };
  }), notes);
}
export const noteIds = page => page.evaluate(() => new Promise(done => {
  const req = indexedDB.open('focusfive_voice', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('pending', { keyPath: 'id' });
  req.onsuccess = () => {
    const all = req.result.transaction('pending').objectStore('pending').getAllKeys();
    all.onsuccess = () => { req.result.close(); done(all.result); };
  };
}));
