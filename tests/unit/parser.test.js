process.env.TZ = 'Australia/Perth';
import test from 'node:test';
import assert from 'node:assert/strict';
const { splitIntoTasks } = await import('../../js/parser.js');
const titles = text => splitIntoTasks(text).map(t => t.title);

test('a real dump naming Mott, Joe and Teddy keeps its own words', () => {
  assert.deepEqual(titles('Ask Mr Mott about the bus. Give Joe his book back. Thank Teddy for helping.'),
    ['Ask Mr Mott about the bus', 'Give Joe his book back', 'Thank Teddy for helping']);
});
test('splits on actions, not on names', () => {
  assert.deepEqual(titles('email Sarah and Mark about the trip and pay the gas bill'), ['Email Sarah and Mark about the trip', 'Pay the gas bill']);
});
test('a time written 3.30pm is not split in two', () => {
  const [task, ...rest] = splitIntoTasks('Dentist tomorrow 3.30pm');
  assert.equal(rest.length, 0);
  assert.equal(new Date(task.due_datetime).getHours(), 15);
});
test('very short tasks are kept and filler is not', () => {
  assert.deepEqual(titles('Bins\nBuy milk\nGym\num'), ['Bins', 'Buy milk', 'Gym']);
});
test('no jargon in the notes it writes', () => {
  const all = splitIntoTasks('Quick five minute jobs: call Mum. Urgent: ring the office. At some point renew my library card').map(t => t.context).join(' ');
  assert.doesNotMatch(all, /sprint|target|capture/i);
});
