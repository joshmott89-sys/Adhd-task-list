import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from './helpers.js';
globalThis.localStorage = fakeStorage();
const T = await import('../../js/timers.js');

test('a timer counts real time, with no ticks in between', () => {
  const t0 = Date.now();
  T.start('sprint', t0);
  assert.equal(T.secondsLeft('sprint', t0 + 120_000), 180);
});
test('a timer carries on if Android closes the app', () => {
  const t0 = Date.now();
  T.setOpen(true); T.start('session', t0);
  T.restoreTimers(t0 + 600_000);
  assert.equal(T.timers.open, true);
  assert.equal(T.secondsLeft('session', t0 + 600_000), 3000);
});
test('a timer that ended while the phone was locked is reported as late, once', () => {
  const t0 = Date.now();
  T.reset('session'); T.start('sprint', t0);
  assert.deepEqual(T.finished(t0 + 3_600_000), [{ name: 'sprint', late: true }]);
  assert.deepEqual(T.finished(t0 + 3_600_000), []);
});
