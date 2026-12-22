import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from './helpers.js';
const { SURVEY } = await import('../../js/survey-questions.js');
const { SURVEY_KEY, MOST_INVITES, readSurvey, changeSurvey, mayInvite, noteInvite, neverInvite, answerTo, writeMessage } = await import('../../js/survey-answers.js');

const DAY = 86400000;
const NOON = new Date('2026-12-22T12:00:00').getTime();
const use = initial => (globalThis.localStorage = fakeStorage(initial));
const seen = (over = {}) => ({ ...readSurvey('x'), firstSeen: NOON, ...over });
const ready = { hasTasks: true, backupToday: false };
const QS = [
  { id: 'a', kind: 'one', ask: 'Which?', options: ['This', 'That'] },
  { id: 'b', kind: 'few', upTo: 2, ask: 'Which two?', options: ['One', 'Two', 'Three'] },
  { id: 'c', kind: 'words', ask: 'Anything else?' }
];

test('every question can be shown', () => {
  const ids = SURVEY.questions.map(q => q.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const q of SURVEY.questions) {
    assert.ok(q.ask && q.why, q.id);
    assert.ok(['one', 'few', 'words'].includes(q.kind), q.id);
    if (q.kind !== 'words') assert.equal(new Set(q.options).size, q.options.length, q.id);
    if (q.kind === 'few') assert.ok(q.upTo >= 2 && q.upTo < q.options.length, q.id);
  }
});
test('the popup waits a day, then asks twice at most, three days apart', () => {
  use();
  const s = seen();
  assert.equal(mayInvite(s, { ...ready, now: NOON + 3600000 }), false);
  assert.equal(mayInvite(s, { ...ready, now: NOON + DAY }), true);
  noteInvite(s, NOON + DAY);
  assert.equal(mayInvite(s, { ...ready, now: NOON + 2 * DAY }), false);
  assert.equal(mayInvite(s, { ...ready, now: NOON + 4 * DAY }), true);
  noteInvite(s, NOON + 4 * DAY);
  assert.equal(s.invites, MOST_INVITES);
  assert.equal(mayInvite(s, { ...ready, now: NOON + 400 * DAY }), false);
});
test('it stays away with nothing on the list, on a backup day, after "No thanks", and once sent', () => {
  use();
  const now = NOON + DAY;
  assert.equal(mayInvite(seen(), { ...ready, now, hasTasks: false }), false);
  assert.equal(mayInvite(seen(), { ...ready, now, backupToday: true }), false);
  assert.equal(mayInvite(seen({ sentAt: NOON }), { ...ready, now }), false);
  const no = seen();
  neverInvite(no);
  assert.equal(mayInvite(no, { ...ready, now }), false);
});
test('answers are kept, a damaged save starts again, and a new round starts fresh', () => {
  use();
  assert.equal(changeSurvey('x', s => { s.answers.a = ['This']; }), true);
  assert.deepEqual(readSurvey('x').answers, { a: ['This'] });
  assert.deepEqual(readSurvey('y').answers, {});
  localStorage.setItem(SURVEY_KEY, '{"id":"x","ans');
  assert.deepEqual(readSurvey('x').answers, {});
  localStorage.full = true;
  assert.equal(changeSurvey('x', s => { s.answers.a = ['That']; }), false);
});
test('the message holds the answered questions and nothing else', () => {
  const s = { answers: { a: ['That'], b: ['One', 'A choice that was taken out'], c: ['  '], old: ['Gone'] } };
  assert.deepEqual(answerTo(s, QS[1]), ['One']);
  assert.equal(writeMessage(s, QS), 'My FocusFive answers\n\nWhich?\nThat\n\nWhich two?\nOne');
});
