import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from './helpers.js';
globalThis.localStorage = fakeStorage({ focusfive_gemini_key: 'k'.repeat(30) });
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const ai = await import('../../js/ai.js');

const answer = tasks => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(tasks) }] } }] }));
const fail = (status, message = '') => new Response(JSON.stringify({ error: { message } }), { status });
function serve(handler) {
  const asked = [];
  globalThis.fetch = async url => { const m = /models\/([^:?]+)/.exec(url)?.[1]; asked.push(m); return handler(m, url); };
  return asked;
}

test('when the first model is retired the spare one sorts instead', async () => {
  const asked = serve(m => (m === 'gemini-3.5-flash-lite' ? fail(404, 'models/x is not found') : answer([{ title: 'Ring Mum' }])));
  const r = await ai.sortText('ring mum');
  assert.equal(r.tasks[0].title, 'Ring Mum');
  assert.equal(r.reason, undefined);
  assert.equal(asked.length, 2);
});
test('all models gone is reported as that, not as being offline', async () => {
  serve(() => fail(404, 'not found'));
  const r = await ai.sortText('ring mum');
  assert.equal(r.reason, 'model');
  assert.equal(r.tasks.length, 1);
});
test('a bad key and an unreadable recording are told apart', async () => {
  serve(() => fail(400, 'API key not valid. Please pass a valid API key.'));
  assert.equal((await ai.sortText('ring mum')).reason, 'auth');
  serve(() => fail(400, 'Request contains an invalid argument.'));
  assert.equal((await ai.sortText('ring mum')).reason, 'bad');
});
test('a used-up free limit is reported as that', async () => {
  serve(() => fail(429));
  assert.equal((await ai.sortText('ring mum')).reason, 'limit');
});
test('no key means the phone splits it, with no complaint', async () => {
  localStorage.removeItem('focusfive_gemini_key');
  const r = await ai.sortText('ring mum');
  assert.deepEqual([r.tasks.length, r.reason], [1, undefined]);
});
test('checking a key does not depend on one model', async () => {
  serve((m, url) => (url.includes('pageSize') ? new Response('{}') : fail(404)));
  assert.equal(await ai.testGeminiKey('x'), 'ok');
});
