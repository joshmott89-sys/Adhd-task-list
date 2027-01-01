import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { main, gather, plain, MODELS } from '../../.github/gemini-review/review.mjs';

const KEY = 'test-key-never-shown';
const SHA = 'abc1234def';
// A made-up change with a known fault: the saved list is looked for under a new name, so every existing list disappears.
const FAULTY = { filename: 'js/store.js', status: 'modified', changes: 2, patch: "@@ -1,3 +1,3 @@\n-const KEY = 'focusfive_grandline_v1';\n+const KEY = 'focusfive_v2';\n export const load = () => JSON.parse(localStorage.getItem(KEY) ?? '{}');" };
const STOP = { verdict: 'stop', summary: 'Tidies how the list is saved.', points: [{ plain: 'Everyone who updates would open the app to an empty list.', file: 'js/store.js', technical: 'KEY changed with no migration from focusfive_grandline_v1.' }] };
const SAFE = { verdict: 'safe', summary: 'Makes the Save button bigger.', points: [] };

const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const says = v => json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'thinking aloud', thought: true }, { text: typeof v === 'string' ? v : JSON.stringify(v) }] } }] });

/** A pretend GitHub and Gemini. `gemini` is the list of answers, in order. */
async function review({ files = [FAULTY], gemini = [() => says(STOP)], comments = [], head = SHA, title = 'Tidy saving', key = KEY } = {}) {
  const seen = { asked: [], writes: [], logs: [], waits: 0 };
  const fetch = async (url, o = {}) => {
    if (url.startsWith('https://generativelanguage.googleapis.com/')) {
      seen.asked.push({ url, model: /models\/([^:]+)/.exec(url)[1], headers: o.headers, body: o.body });
      return gemini[Math.min(seen.asked.length, gemini.length) - 1]();
    }
    const path = url.replace('https://api.github.com/repos/o/r/', '');
    if (o.method !== 'GET') { seen.writes.push({ method: o.method, path, body: JSON.parse(o.body).body }); return json({}); }
    if (path === 'pulls/7') return json({ title, head: { sha: head } });
    if (path.startsWith('pulls/7/files')) return json(files);
    if (path.startsWith('issues/7/comments')) return json(comments);
    if (path.startsWith('contents/')) return new Response('whole file here');
    throw new Error(`unexpected ${path}`);
  };
  await main({ GITHUB_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', PR_NUMBER: '7', HEAD_SHA: SHA, GEMINI_API_KEY: key }, { fetch, wait: async () => { seen.waits++; }, log: l => seen.logs.push(l) });
  return { ...seen, said: seen.writes[0]?.body ?? '' };
}

test('the faulty change reaches Gemini and its warning becomes one comment', async () => {
  const r = await review();
  assert.match(r.asked[0].body, /focusfive_v2/);
  assert.match(r.asked[0].body, /whole file here/);
  assert.equal(r.writes.length, 1);
  assert.match(r.said, /## 🛑 Stop/);
  assert.match(r.said, /1\. Everyone who updates would open the app to an empty list\./);
  assert.match(r.said, /read change abc1234/);
});
test('a later update edits the same comment, and never someone else\'s', async () => {
  const comments = [{ id: 1, user: { login: 'stranger' }, body: '<!-- gemini-review --> fake' }, { id: 2, user: { login: 'github-actions[bot]' }, body: '<!-- gemini-review -->\nold' }];
  const r = await review({ comments });
  assert.deepEqual([r.writes[0].method, r.writes[0].path], ['PATCH', 'issues/comments/2']);
});
test('a verdict on an older version is not posted', async () => assert.equal((await review({ head: 'newer' })).writes.length, 0));

test('the only things it ever writes are comments', async () => {
  for (const gemini of [[() => says(STOP)], [() => says(SAFE)], [() => json({}, 500)]])
    for (const w of (await review({ gemini })).writes) assert.match(w.path, /^issues\/(7\/comments|comments\/\d+)$/);
});
test('the key goes in a header only, never in an address, a log or a comment', async () => {
  for (const gemini of [[() => says(SAFE)], [() => json({ error: { message: `API key not valid: ${KEY}` } }, 400)], [() => json({}, 403)]]) {
    const r = await review({ gemini });
    assert.equal(r.asked[0].headers['x-goog-api-key'], KEY);
    assert.ok(!JSON.stringify([r.asked.map(a => a.url), r.asked.map(a => a.body), r.logs, r.writes]).includes(KEY));
  }
});

test('with no key, no credit or a used-up limit it says there is no verdict, and never "safe"', async () => {
  const cases = [
    [{ key: '' }, /hasn't been added/], [{ gemini: [() => json({}, 402)] }, /credit has run out/],
    [{ gemini: [() => json({}, 429)] }, /free limit is used up/], [{ gemini: [() => json({}, 503)] }, /couldn't be reached/],
    [{ gemini: [() => { throw new Error('offline'); }] }, /couldn't be reached/], [{ gemini: [() => says('not json')] }, /couldn't be reached/],
    [{ gemini: [() => says({ verdict: 'great', summary: '', points: [] })] }, /couldn't be reached/],
  ];
  for (const [o, why] of cases) { const r = await review(o); assert.match(r.said, /No verdict/); assert.match(r.said, why); assert.doesNotMatch(r.said, /Safe to merge/); }
});
test('when the main model is used up the smaller one answers, and the comment names it', async () => {
  const r = await review({ gemini: [() => json({}, 429), () => says(SAFE)] });
  assert.deepEqual(r.asked.map(a => a.model), MODELS);
  assert.match(r.said, /Safe to merge[\s\S]*flash-lite/);
});

test('a key in the change is hidden from Gemini and always means stop', async () => {
  const secret = 'AIza' + 'x'.repeat(35);
  const r = await review({ files: [{ ...FAULTY, patch: `@@\n+const k = '${secret}'` }], gemini: [() => says(SAFE)] });
  assert.ok(!r.asked[0].body.includes(secret));
  assert.match(r.said, /🛑 Stop[\s\S]*secret key/);
  const removing = await review({ files: [{ ...FAULTY, patch: `@@\n-const k = '${secret}'` }], gemini: [() => says(SAFE)] });
  assert.match(removing.said, /Safe to merge/);
});
test('"safe" is not enough when part of the change was not read or the checks were altered', async () => {
  const big = await review({ files: [FAULTY, { filename: 'js/huge.js', status: 'modified', changes: 9000 }], gemini: [() => says(SAFE)] });
  assert.match(big.said, /⚠️ Look again[\s\S]*js\/huge\.js/);
  const checks = await review({ files: [{ ...FAULTY, filename: '.github/workflows/test.yml' }], gemini: [() => says(SAFE)] });
  assert.match(checks.said, /⚠️ Look again[\s\S]*automatic checks/);
});
test('what is too long is listed as unread, with the app read before its tests', async () => {
  const file = (filename, n) => ({ filename, status: 'added', changes: 1, patch: '+'.padEnd(n, 'x') });
  const r = await gather([file('tests/a.js', 300_000), file('js/a.js', 300_000)], async () => '');
  assert.deepEqual(r.unread, ['tests/a.js']);
});
test('a change of pictures only is not called safe', async () => assert.match((await review({ files: [{ filename: 'icon.png', status: 'modified', changes: 0 }] })).said, /No verdict/));

test('words from the model cannot add links, mentions, pictures or hidden text to the comment', async () => {
  const nasty = 'Hi @someone see https://evil.example/x and ![p](http://evil.example/p.png) <img src=x> [go](www.evil.example) closes #12 \u202e';
  const out = plain(nasty);
  assert.doesNotMatch(out, /https?:|www\.|<img|@s|#1|\u202e|[^\\]\[/);
  const r = await review({ gemini: [() => says({ ...STOP, points: [{ plain: nasty, file: nasty, technical: '</details>' + nasty }] })] });
  assert.equal(r.said.match(/<\/details>/g).length, 1);
});
test('the change is fenced off from the instructions with a marker it cannot guess', async () => {
  const [a, b] = [await review(), await review()].map(r => JSON.parse(r.asked[0].body));
  const fence = x => /<<<(CHANGE-\w+)/.exec(x.contents[0].parts[0].text)[1];
  assert.notEqual(fence(a), fence(b));
  assert.ok(!a.systemInstruction.parts[0].text.includes('focusfive_v2'));
});

test('the workflow keeps its safety rules', () => {
  const yml = readFileSync(new URL('../../.github/workflows/gemini-review.yml', import.meta.url), 'utf8');
  const code = yml.replace(/(^|\s)#.*$/gm, '');
  assert.match(code, /head\.repo\.full_name == github\.repository/); // other people's copies never reach the key
  assert.doesNotMatch(code, /uses:|contents: write|git (fetch|clone|checkout)|npm |head\.ref/);
  for (const [, run] of code.matchAll(/run:([\s\S]*?)(?=\n\s*- name|$)/g)) assert.doesNotMatch(run, /\$\{\{/); // nothing from the change is pasted into a command
  assert.equal(code.match(/secrets\./g).length, 1);
});
