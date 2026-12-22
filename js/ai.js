// Sorting words and voice notes with free AI. Main: Google Gemini. Spare key: Groq.
// Keys are typed in by the person and live only on this phone.
import { getText } from './store.js';
import { cleanDue } from './dates.js';
import { splitIntoTasks } from './parser.js';

export const GEMINI_KEY = 'focusfive_gemini_key';
export const GROQ_KEY = 'focusfive_groq_key';
export const ABOUT_KEY = 'focusfive_context';

// Tried in order. If Google retires the first, or its free limit runs out, the next one takes over.
// The "-latest" names are kept pointing at a current model by Google.
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta/models';
const GROQ_API = 'https://api.groq.com/openai/v1';
const GROQ_LISTEN_MODEL = 'whisper-large-v3-turbo';
const GROQ_SORT_MODEL = 'openai/gpt-oss-20b';

export const hasGemini = () => Boolean(getText(GEMINI_KEY));
export const hasGroq = () => Boolean(getText(GROQ_KEY));
export const hasAnyKey = () => hasGemini() || hasGroq();

const TASK_ITEM_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    context: { type: "STRING" },
    category: { type: "STRING" },
    duration_mins: { type: "NUMBER" },
    emotional_score: { type: "NUMBER" },
    urgency_score: { type: "NUMBER" },
    life_score: { type: "NUMBER" },
    due_datetime: { type: "STRING", nullable: true },
    needs_urgent_nudge: { type: "BOOLEAN" }
  },
  required: ["title", "context", "category", "duration_mins", "emotional_score", "urgency_score", "life_score", "needs_urgent_nudge"]
};

function buildTriageInstruction() {
  const now = new Date();
  const offMin = -now.getTimezoneOffset();
  const sign = offMin >= 0 ? '+' : '-';
  const pad = n => String(Math.floor(Math.abs(n))).padStart(2, '0');
  const offset = `${sign}${pad(offMin / 60)}:${pad(offMin % 60)}`;
  const localNow = now.toLocaleString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const about = getText(ABOUT_KEY);

  return `You sort a busy school teacher's spoken or typed brain-dump into a to-do list. He has ADHD, so tasks must be small, concrete and ready to act on.

Right now it is ${localNow} (UTC${offset}).
${about ? `\nWhat he has told you about his day and the words he uses:\n"""${about.slice(0, 1200)}"""\n` : ''}
How to split:
- Make a separate task whenever the person, the action or the time is different. "Interview Joe and Teddy, then ring both sets of parents" is four tasks.
- Keep it as one task when it is a single action. "Buy milk, bread and eggs" is one task. "Email Sarah and Mark about the trip" is one task.
- Ignore filler, false starts and anything that is not something to do. If there is nothing to do, return an empty list.
- Never invent tasks, names or times that were not said.

For each task:
- title: starts with a verb, at most 9 words, keeps the names that were said.
- context: at most 5 words on why or when (for example "Before Period 4" or "Parent waiting").
- category: one of Student Support, Communication, Teaching & Prep, Admin, Quick Errands, Personal & Health.
- duration_mins: a realistic whole number. Quick calls, texts, emails and forms are 2 to 5.
- emotional_score 1-10: how much dread, tension or guilt clearing it removes.
- urgency_score 1-10: how soon it must happen. Judge each task on its own, from what was said about that task and how it was said.
- life_score 1-10: effect on student safety, health, family, money or core teaching duties.
- needs_urgent_nudge: true only if it must happen today or someone is waiting on it.
- due_datetime: only if a time or day was said. Write it as ISO 8601 with the offset ${offset}, worked out from the time above. If a day was said with no time, use 23:59 on that day. Otherwise null.`;
}

// Every AI call resolves to { ok: true, ... } or { ok: false, reason }.
//   nokey    no key saved
//   auth     the key was turned down
//   limit    the free allowance is used up for now
//   model    the AI model is no longer offered
//   busy     the service is having trouble, or took too long
//   network  the phone could not reach the service
//   bad      this one note or answer could not be used; others may be fine
async function reasonFor(response) {
  let detail = '';
  try { detail = await response.text(); } catch (e) {}
  const s = response.status;
  if (s === 429) return 'limit';
  if (s === 401 || s === 403) return 'auth';
  if (s === 400 && /api[ _]?key/i.test(detail)) return 'auth';
  if (s === 404 || /model[^.]{0,80}(not found|decommissioned|no longer|not supported|does not exist)/i.test(detail)) return 'model';
  if (s >= 500 || s === 408) return 'busy';
  return 'bad';
}

async function send(url, options, ms) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) return { ok: false, reason: await reasonFor(response) };
    return { ok: true, body: await response.json() };
  } catch (err) {
    if (err instanceof SyntaxError) return { ok: false, reason: 'bad' };
    return err.name === 'AbortError' ? { ok: false, reason: 'busy', slow: true } : { ok: false, reason: 'network' };
  } finally {
    clearTimeout(id);
  }
}

function cleanTasks(list) {
  if (!Array.isArray(list)) return null;
  return list
    .filter(t => t && typeof t.title === 'string' && t.title.trim())
    .map(t => ({
      ...t,
      title: t.title.trim().slice(0, 120),
      context: String(t.context || '').slice(0, 60),
      due_datetime: cleanDue(t.due_datetime)
    }));
}

function readTasks(text, pick = x => x) {
  try {
    const tasks = cleanTasks(pick(JSON.parse(text)));
    return tasks ? { ok: true, tasks } : { ok: false, reason: 'bad' };
  } catch (e) {
    return { ok: false, reason: 'bad' };
  }
}

const pause = ms => new Promise(r => setTimeout(r, ms));

async function askGemini(parts) {
  const key = getText(GEMINI_KEY);
  if (!key) return { ok: false, reason: 'nokey' };
  const body = JSON.stringify({
    contents: [{ parts }],
    systemInstruction: { parts: [{ text: buildTriageInstruction() }] },
    generationConfig: { responseMimeType: 'application/json', responseSchema: { type: 'ARRAY', items: TASK_ITEM_SCHEMA } }
  });
  let first = null;
  for (const model of GEMINI_MODELS) {
    const options = { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body };
    let result = await send(`${GEMINI_API}/${model}:generateContent`, options, 45000);
    if (result.reason === 'network') {
      await pause(1200);
      result = await send(`${GEMINI_API}/${model}:generateContent`, options, 45000);
    }
    if (result.ok) {
      const text = result.body?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      return readTasks(text);
    }
    // Keep the most useful reason: "limit" or "busy" says more than "that model is gone".
    if (!first || first.reason === 'model') first = result;
    if (result.slow || !['model', 'limit', 'busy'].includes(result.reason)) return result;
  }
  return first;
}

async function groqListen(audio) {
  const key = getText(GROQ_KEY);
  if (!key) return { ok: false, reason: 'nokey' };
  const ext = /wav/.test(audio.type) ? 'wav' : /mp4|m4a|aac/.test(audio.type) ? 'm4a' : /ogg/.test(audio.type) ? 'ogg' : 'webm';
  const form = new FormData();
  form.append('file', audio, `voice-note.${ext}`);
  form.append('model', GROQ_LISTEN_MODEL);
  form.append('response_format', 'json');
  const result = await send(`${GROQ_API}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form }, 45000);
  return result.ok ? { ok: true, text: String(result.body.text || '').trim() } : result;
}

async function groqSort(text) {
  const key = getText(GROQ_KEY);
  if (!key) return { ok: false, reason: 'nokey' };
  const result = await send(`${GROQ_API}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: GROQ_SORT_MODEL,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildTriageInstruction() + '\n\nReply with JSON only, shaped as {"tasks": [ ... ]}, each task using exactly the field names above.' },
        { role: 'user', content: text }
      ]
    })
  }, 30000);
  return result.ok ? readTasks(result.body?.choices?.[0]?.message?.content || '', o => o.tasks) : result;
}

// When both services fail, report the one the person can do most about.
const MOST_USEFUL = ['auth', 'model', 'limit', 'busy', 'network', 'bad', 'nokey'];
function worst(a, b) { return MOST_USEFUL.find(r => r === a || r === b); }

// Typed words always become tasks: AI first, then the phone's own splitter.
// "reason" says why the AI was not used, when there is a key and it should have been.
export async function sortText(text) {
  if (!hasAnyKey()) return { tasks: splitIntoTasks(text) };
  if (navigator.onLine === false) return { tasks: splitIntoTasks(text), reason: 'network' };
  const viaGemini = await askGemini([{ text }]);
  if (viaGemini.ok) return { tasks: viaGemini.tasks };
  const viaGroq = await groqSort(text);
  if (viaGroq.ok) return { tasks: viaGroq.tasks };
  return { tasks: splitIntoTasks(text), reason: worst(viaGemini.reason, viaGroq.reason) };
}

// Voice notes: { tasks, words? } or { reason } when the note has to wait.
export async function sortVoice(audio) {
  if (!hasAnyKey()) return { reason: 'nokey' };
  if (navigator.onLine === false) return { reason: 'network' };
  let reason = 'nokey';
  if (hasGemini()) {
    const data = await toBase64(audio);
    const mimeType = (audio.type || 'audio/wav').split(';')[0];
    const viaGemini = await askGemini([{ inlineData: { mimeType, data } }, { text: 'Sort this voice note into tasks.' }]);
    if (viaGemini.ok) return { tasks: viaGemini.tasks };
    reason = viaGemini.reason;
  }
  if (hasGroq()) {
    const heard = await groqListen(audio);
    if (heard.ok) {
      if (!heard.text) return { tasks: [] };
      const viaGroq = await groqSort(heard.text);
      return { tasks: viaGroq.ok ? viaGroq.tasks : splitIntoTasks(heard.text), words: heard.text };
    }
    reason = worst(reason, heard.reason);
  }
  return { reason };
}

// Key checks ask for the list of models, so a retired model never looks like a bad key.
async function testKey(url, headers) {
  const result = await send(url, { headers }, 12000);
  if (result.ok) return 'ok';
  return result.reason === 'auth' || result.reason === 'bad' ? 'bad' : 'unknown';
}
export const testGeminiKey = key => testKey(`${GEMINI_API}?pageSize=1`, { 'x-goog-api-key': key });
export const testGroqKey = key => testKey(`${GROQ_API}/models`, { Authorization: `Bearer ${key}` });

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
