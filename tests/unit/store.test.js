import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from './helpers.js';
const store = await import('../../js/store.js');
const { STORAGE_KEY, SPARE_KEY, DAMAGED_KEY } = store;

const saved = (...titles) => JSON.stringify({ tasks: titles.map((title, i) => ({ id: `t${i}`, title, created_at: Date.now() })), completedWins: [] });
const titles = () => JSON.parse(localStorage.getItem(STORAGE_KEY)).tasks.map(t => t.title);
const use = initial => (globalThis.localStorage = fakeStorage(initial));

test('two open windows add to one list instead of overwriting it', () => {
  use({ [STORAGE_KEY]: saved('One') });
  store.load();
  // The other window saves a task after this one has loaded.
  localStorage.setItem(STORAGE_KEY, saved('One', 'From the other window'));
  store.commit(s => s.tasks.push({ id: 'x', title: 'From this window' }));
  assert.deepEqual(titles(), ['One', 'From the other window', 'From this window']);
});
test('a damaged save brings back the last good copy and keeps the damaged one', () => {
  use({ [STORAGE_KEY]: saved('One') });
  store.load();
  store.commit(s => s.tasks.push({ id: 'x', title: 'Two' }));
  localStorage.setItem(STORAGE_KEY, localStorage.getItem(STORAGE_KEY).slice(0, 40));
  assert.equal(store.load(), 'recovered');
  assert.deepEqual(titles(), ['One']);
  assert.equal(localStorage.getItem(DAMAGED_KEY).length, 40);
});
test('a damaged save with no spare copy is set aside, not erased', () => {
  use({ [STORAGE_KEY]: '{"tasks":[{"id":"a"' });
  assert.equal(store.load(), 'damaged');
  store.commit(s => s.tasks.push({ id: 'x', title: 'New' }));
  assert.equal(localStorage.getItem(DAMAGED_KEY), '{"tasks":[{"id":"a"');
  assert.deepEqual(titles(), ['New']);
});
test('one odd entry does not cost the rest of the list', () => {
  use({ [STORAGE_KEY]: JSON.stringify({ tasks: [null, { title: 'Kept' }, 5], completedWins: null, dismissedReminders: 'x' }) });
  assert.equal(store.load(), 'ok');
  assert.equal(store.state.tasks.length, 1);
  assert.ok(store.state.tasks[0].id);
});
test('a full phone gives up the spare copy first, then says so', () => {
  use({ [STORAGE_KEY]: saved('One') });
  store.load();
  let told = 0;
  store.whenSaveFails(() => told++);
  localStorage.full = true;
  assert.equal(store.commit(s => s.tasks.push({ id: 'x', title: 'Two' })), false);
  assert.equal(told, 1);
  assert.equal(localStorage.getItem(SPARE_KEY), null);
  assert.equal(store.state.tasks.length, 1); // the screen shows only what is really saved
});
test('a list saved by the last version loads unchanged', () => {
  const now = Date.now();
  const old = { tasks: [{ id: 'tsk_1', title: 'Ring the school', context: 'Parent waiting', category: 'Communication', duration_mins: 5, emotional_score: 6, urgency_score: 7, life_score: 6, base_urgency_score: 64, due_datetime: null, needs_urgent_nudge: false, created_at: now - 1000, last_interacted_at: now - 1000 }], completedWins: [{ id: 'win_1', title: 'Paid rates', category: 'Admin', completed_at: now - 5000 }], simDayOffset: 0, darkMode: true, dismissedReminders: ['due_a'] };
  use({ [STORAGE_KEY]: JSON.stringify(old) });
  store.load();
  assert.deepEqual(store.state.tasks, old.tasks);
  assert.deepEqual(store.state.completedWins, old.completedWins);
  assert.equal(store.state.darkMode, true);
  // An untouched copy of the old list is kept, whatever happens next.
  store.commit(s => { s.tasks = []; });
  store.load();
  assert.deepEqual(JSON.parse(localStorage.getItem(store.FIRST_KEY)), old);
});
