process.env.TZ = 'Australia/Perth';
import test from 'node:test';
import assert from 'node:assert/strict';
const { tierOf, topFive, daysWaiting } = await import('../../js/ranking.js');

const DAY = 86400000;
const NOW = new Date(2026, 11, 22, 11, 0).getTime();
let n = 0;
const task = (title, over = {}, ageDays = 0) => ({ id: `t${n++}`, title, base_urgency_score: 50, created_at: NOW - ageDays * DAY, last_interacted_at: NOW - ageDays * DAY, ...over });

test('age alone never turns a task red or puts it first', () => {
  const old = task('Ordinary, 4 days old', { base_urgency_score: 60 }, 4);
  const fresh = task('Fresh and more important', { base_urgency_score: 70 });
  assert.equal(tierOf(old, NOW), 'standard');
  assert.deepEqual(topFive([old, fresh], NOW).map(t => t.id), [fresh.id, old.id]);
});
test('urgent, due today and overdue are red', () => {
  assert.equal(tierOf(task('a', { needs_urgent_nudge: true }), NOW), 'pressing');
  assert.equal(tierOf(task('b', { due_datetime: new Date(NOW + 3600000).toISOString() }), NOW), 'pressing');
  assert.equal(tierOf(task('c', { due_datetime: new Date(NOW - 3600000).toISOString() }), NOW), 'pressing');
  assert.equal(tierOf(task('d', { due_datetime: new Date(NOW + 3 * DAY).toISOString() }), NOW), 'standard');
});
test('an old task still earns a place in the five', () => {
  const old = task('Forgotten', { base_urgency_score: 30 }, 6);
  const busy = Array.from({ length: 8 }, (_, i) => task(`Fresh ${i}`, { base_urgency_score: 65 }));
  assert.ok(topFive([...busy, old], NOW).some(t => t.id === old.id));
  assert.equal(topFive([...busy, old], NOW).length, 5);
});
test('at most two waiting cards when there is other work', () => {
  const olds = Array.from({ length: 5 }, (_, i) => task(`Old ${i}`, {}, 9));
  const fresh = Array.from({ length: 5 }, (_, i) => task(`Fresh ${i}`));
  assert.equal(topFive([...olds, ...fresh], NOW).filter(t => tierOf(t, NOW) === 'waiting').length, 2);
});
test('a task due next week is not nagged about for waiting', () => {
  assert.equal(daysWaiting(task('Later', { due_datetime: new Date(NOW + 7 * DAY).toISOString() }, 6), NOW), 0);
});
