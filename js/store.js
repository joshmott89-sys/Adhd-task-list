// The saved list. Everything the person has told the app lives in one record on this phone.
//
// Two rules keep tasks from vanishing:
// 1. Every change goes through commit(), which re-reads the saved record, changes it and writes it back
//    in one step. A second open window therefore adds to the list instead of overwriting it.
// 2. The last readable copy is kept beside the main one, and a damaged record is set aside, never erased.

export const STORAGE_KEY = 'focusfive_grandline_v1'; // same key as every earlier version
export const SPARE_KEY = `${STORAGE_KEY}_spare`;
export const FIRST_KEY = `${STORAGE_KEY}_before_update`;
export const DAMAGED_KEY = `${STORAGE_KEY}_damaged`;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const SNOOZE_DAYS = 3;
const WINS_KEPT_MS = 56 * DAY_MS;

export function emptyState() {
  return { tasks: [], completedWins: [], darkMode: false, dismissedReminders: [], pendingDumps: [], sortedNotes: [] };
}

export let state = emptyState();
let onSaveFailed = () => {};
export function whenSaveFails(fn) { onSaveFailed = fn; }

export function newId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function asList(value) { return Array.isArray(value) ? value : []; }

// Turns a saved record from this or any earlier version into a safe state. Null means unreadable.
export function tidy(parsed, now = Date.now()) {
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.tasks)) return null;
  const next = { ...emptyState(), ...parsed };
  delete next.simDayOffset; // left over from the old test tools
  next.darkMode = Boolean(parsed.darkMode);
  next.tasks = parsed.tasks
    .filter(t => t && typeof t === 'object' && String(t.title || '').trim())
    .map(t => {
      const created = Math.min(Number(t.created_at) || now, now);
      const task = {
        ...t,
        id: t.id ? String(t.id) : newId('tsk'),
        title: String(t.title),
        created_at: created,
        last_interacted_at: Math.min(Number(t.last_interacted_at) || created, now)
      };
      if (task.snoozed_until > now + SNOOZE_DAYS * DAY_MS) task.snoozed_until = now + SNOOZE_DAYS * DAY_MS;
      return task;
    });
  next.completedWins = asList(parsed.completedWins)
    .filter(w => w && typeof w === 'object')
    .map(w => ({ ...w, completed_at: Math.min(Number(w.completed_at) || now, now) }))
    .filter(w => w.completed_at >= now - WINS_KEPT_MS);
  next.dismissedReminders = asList(parsed.dismissedReminders).slice(-50);
  next.pendingDumps = asList(parsed.pendingDumps).filter(d => d && d.id && String(d.text || '').trim());
  next.sortedNotes = asList(parsed.sortedNotes).slice(-30);
  return next;
}

function read(key) {
  let raw = null;
  try { raw = localStorage.getItem(key); } catch (e) {}
  if (!raw) return { raw: null, saved: null };
  try { return { raw, saved: tidy(JSON.parse(raw)) }; } catch (e) { return { raw, saved: null }; }
}

function write(key, value) {
  try { localStorage.setItem(key, value); return true; } catch (e) { return false; }
}

// Returns 'ok', 'new', 'recovered' (damaged, spare copy used) or 'damaged' (nothing readable, original set aside).
export function load() {
  const { raw, saved } = read(STORAGE_KEY);
  if (saved) {
    // The list exactly as the older version left it, copied once and never touched again. Backups could
    // not be saved from that version on Android, so this stands in for one.
    if (getText(SPARE_KEY) === '' && getText(FIRST_KEY) === '') write(FIRST_KEY, raw);
    state = saved;
    write(SPARE_KEY, raw);
    return 'ok';
  }
  const spare = read(SPARE_KEY).saved;
  if (raw) write(DAMAGED_KEY, raw);
  if (spare) {
    state = spare;
    write(STORAGE_KEY, JSON.stringify(state));
    return raw ? 'recovered' : 'ok';
  }
  state = emptyState();
  return raw ? 'damaged' : 'new';
}

// Picks up what another window saved. Returns true when something was read.
export function reload() {
  const { saved } = read(STORAGE_KEY);
  if (saved) state = saved;
  return Boolean(saved);
}

// Applies one change to the newest saved record. If the phone will not save it, nothing changes and
// this returns false, so the screen never shows something that would be gone tomorrow.
export function commit(change) {
  const { raw, saved } = read(STORAGE_KEY);
  const next = saved || structuredClone(state);
  change(next);
  const text = JSON.stringify(next);
  if (raw && saved) write(SPARE_KEY, raw);
  let ok = write(STORAGE_KEY, text);
  if (!ok) {
    // Out of space: the spare copy is worth less than the change itself.
    try { localStorage.removeItem(SPARE_KEY); } catch (e) {}
    ok = write(STORAGE_KEY, text);
  }
  if (ok) state = next; else onSaveFailed();
  return ok;
}

// Small text settings (keys, notes about the day, half-typed words).
export function getText(name) {
  try { return (localStorage.getItem(name) || '').trim(); } catch (e) { return ''; }
}
export function setText(name, value) {
  if (value) return write(name, value);
  try { localStorage.removeItem(name); return true; } catch (e) { return false; }
}
