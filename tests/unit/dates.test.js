process.env.TZ = 'Australia/Perth';
import test from 'node:test';
import assert from 'node:assert/strict';
const { parseWhen, formatDue, cleanDue } = await import('../../js/dates.js');

const NOW = new Date(2026, 11, 22, 11, 0).getTime(); // Tuesday 22 December 2026, 11:00 am
const at = (y, m, d, h = 23, min = 59) => new Date(y, m - 1, d, h, min).toISOString();

const CASES = [
  ['Dentist Thursday 3pm', at(2026, 12, 24, 15, 0)],
  ['Dentist on thurs at 3', at(2026, 12, 24, 15, 0)],
  ['Call the plumber at 3.30pm tomorrow', at(2026, 12, 23, 15, 30)],
  ['Ring Mum 9am', at(2026, 12, 23, 9, 0)],
  ['Ring Mum 3pm', at(2026, 12, 22, 15, 0)],
  ['Staff meeting Tuesday 9am', at(2026, 12, 29, 9, 0)],
  ['Marking due next Thursday', at(2026, 12, 31)],
  ['Pay the bill by Friday', at(2026, 12, 25)],
  ['Excursion form 14 January', at(2027, 1, 14)],
  ['Reports due Jan 5th at 10am', at(2027, 1, 5, 10, 0)],
  ['Post the parcel today', at(2026, 12, 22)],
  ['Lunch duty tomorrow at noon', at(2026, 12, 23, 12, 0)],
  ['Check the oven in 20 minutes', new Date(NOW + 20 * 60000).toISOString()],
  ['Call Mum at 7 tonight', at(2026, 12, 22, 19, 0)],
  ['Dinner tomorrow evening at 8', at(2026, 12, 23, 20, 0)],
  ['Swim tomorrow morning at 6', at(2026, 12, 23, 6, 0)],
  ['Passport due 1 March 2028', at(2028, 3, 1)],
  ['Print Period 3 worksheets', null],
  ['Mark last Friday’s quiz', null],
  ['Buy sun cream', null],
  ['Meet 5 parents', null]
];
for (const [words, want] of CASES) test(`"${words}"`, () => assert.equal(parseWhen(words, NOW), want));

const due = (iso) => formatDue({ due_datetime: iso }, NOW).replace(/\s/g, ' ').toLowerCase();
test('a due date always shows its day', () => {
  assert.match(due(at(2026, 12, 25, 6, 35)), /^due fri 6:35 am$/);
  assert.match(due(at(2026, 12, 22, 15, 0)), /^due today 3:00 pm$/);
  assert.match(due(at(2026, 12, 23, 9, 0)), /^due tomorrow 9:00 am$/);
  assert.match(due(at(2027, 1, 14, 9, 0)), /^due thu 14 jan 2027 9:00 am$/);
  assert.match(due(at(2026, 12, 21, 9, 0)), /^was due yesterday 9:00 am$/);
});
test('a due day with no time shows the day alone and lasts all day', () => {
  assert.equal(due(at(2026, 12, 24)), 'due thu');
  assert.equal(due(at(2026, 12, 22, 0, 0)), 'due today');
});
test('a bare date from the AI means that day here, not in London', () => {
  assert.equal(cleanDue('2026-12-24'), at(2026, 12, 24));
  assert.equal(cleanDue('2026-12-24T15:00:00+08:00'), at(2026, 12, 24, 15, 0));
  assert.equal(cleanDue('soon'), null);
});
