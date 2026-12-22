// The top five, the full list, and changing a task.
import { state, commit } from './store.js';
import { topFive, activeTasks, snoozedTasks, tierOf, daysWaiting, isSnoozed, baseScore, WAITING_DAYS } from './ranking.js';
import { formatDue, formatDay, formatTime, dueMs, isDayOnly } from './dates.js';
import { $, el, render, openSheet, closeSheet } from './ui.js';
import { completeTask, dropTask, snoozeTask, wakeTask, changeTask, findTask } from './tasks.js';
import { playDrum } from './sound.js';

const TICK = '<svg class="w-5 h-5 text-charcoalInk opacity-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';

// Notes written by earlier versions of the app, in words that mean something.
const OLD_NOTES = {
  'Quick 5-min sprint target': 'Quick job',
  'Voice capture': '',
  'Timed reminder': '',
  'Low urgency • Whenever': 'Whenever',
  'Flagged urgent • Today': 'Urgent'
};
export function noteOf(task) {
  const note = task.context || '';
  return note in OLD_NOTES ? OLD_NOTES[note] : note;
}
// The date comes first so a long note can never push it off the card.
export function detailLine(task, now = Date.now()) {
  return [formatDue(task, now), noteOf(task)].filter(Boolean).join(' • ');
}

export function stampDone(card) {
  card.querySelector('.cleared-ink-stamp')?.remove();
  card.appendChild(el('div', 'cleared-ink-stamp text-xl sm:text-2xl', 'Done!'));
  const stage = $('main-stage');
  stage.classList.remove('done-shake');
  void stage.offsetWidth;
  stage.classList.add('done-shake');
  playDrum();
}

function tick(task, card, button) {
  // Saved first. The stamp is only for show, so Undo or closing the app part-way loses nothing.
  if (card.dataset.done || !completeTask(task.id)) return;
  card.dataset.done = '1';
  button.classList.add('is-ticked');
  stampDone(card);
  setTimeout(() => card.classList.add('task-card-exit'), 280);
  setTimeout(() => render(), 520);
}

function makeCard(task, { withButtons = false, line } = {}) {
  const now = Date.now();
  const tier = tierOf(task, now);
  const card = el('li', `relative rounded-2xl manga-panel overflow-hidden ${tier === 'waiting' ? 'tier-aged' : 'bg-[#FFFDF9] dark:bg-slate-800'} ${tier === 'pressing' ? 'tier-critical' : ''}`);
  card.dataset.taskId = task.id;
  const row = el('div', 'flex items-stretch');

  const check = el('button', 'tick-btn shrink-0 w-14 min-h-[60px] flex items-center justify-center');
  check.type = 'button';
  check.setAttribute('aria-label', `Done: ${task.title}`);
  check.innerHTML = `<span class="tick-box w-8 h-8 rounded-xl border-[2.5px] border-charcoalInk dark:border-parchment bg-parchment dark:bg-slate-900 flex items-center justify-center">${TICK}</span>`;
  check.addEventListener('click', () => tick(task, card, check));

  const words = el('button', 'flex-1 min-w-0 py-3 pr-4 text-left');
  words.type = 'button';
  words.append(el('span', 'block text-[17px] font-bold text-charcoalInk dark:text-parchment leading-snug break-words', task.title));
  const detail = line ?? detailLine(task, now);
  if (tier === 'waiting' && !line) {
    const days = daysWaiting(task, now);
    words.append(el('span', 'mt-0.5 block text-sm font-bold text-stone-700 dark:text-amber-200', [`Waiting ${days} days`, detail].filter(Boolean).join(' • ')));
  } else if (detail) {
    words.append(el('span', `mt-0.5 block text-sm font-bold break-words ${tier === 'pressing' ? 'text-[#B42318] dark:text-red-300' : 'text-stone-600 dark:text-slate-300'}`, detail));
  }
  words.setAttribute('aria-label', `Change: ${task.title}`);
  words.addEventListener('click', () => openEdit(task.id));
  row.append(check, words);
  card.append(row);

  if (withButtons && tier === 'waiting') {
    const bar = el('div', 'px-4 pb-4 pt-1 grid grid-cols-2 gap-4');
    const snooze = el('button', 'manga-btn min-h-[48px] rounded-xl bg-[#FFFDF9] dark:bg-slate-800 border-2 border-charcoalInk dark:border-parchment font-display text-sm font-bold uppercase tracking-wider text-charcoalInk dark:text-parchment', 'Snooze 3 days');
    const drop = el('button', 'drop-btn min-h-[48px] rounded-xl font-display text-sm font-bold uppercase tracking-wider', 'Drop it');
    snooze.type = drop.type = 'button';
    snooze.addEventListener('click', () => { snoozeTask(task.id); render(); });
    drop.addEventListener('click', () => { dropTask(task.id); render(); });
    bar.append(snooze, drop);
    card.append(bar);
  }
  return card;
}

// --- Heads up ---
function renderHeadsUp(five, now) {
  const seen = key => state.dismissedReminders.includes(key);
  const show = (key, title, body) => {
    $('reminder-banner').dataset.reminderKey = key;
    $('reminder-banner-title').textContent = title;
    $('reminder-banner-body').textContent = body;
    $('reminder-banner').classList.remove('hidden');
  };
  for (const task of five) {
    const due = dueMs(task);
    if (due === null || isDayOnly(new Date(due))) continue;
    const hours = (due - now) / 3600000;
    const key = `due_${task.id}_${due}`;
    if (hours > -2 && hours <= 3 && !seen(key)) {
      const time = formatTime(new Date(due));
      return show(key, hours > 0 ? `Coming up at ${time}` : `Was due at ${time}`, task.title);
    }
  }
  for (const task of five) {
    const days = daysWaiting(task, now);
    const key = `aged_${task.id}_${days}`;
    if (days >= WAITING_DAYS && !seen(key)) {
      return show(key, `Waiting ${days} days`, task.title);
    }
  }
  $('reminder-banner').classList.add('hidden');
}
export function dismissHeadsUp() {
  const key = $('reminder-banner').dataset.reminderKey;
  if (key) commit(s => { if (!s.dismissedReminders.includes(key)) s.dismissedReminders.push(key); });
  render();
}

// --- Top five ---
let drawnIds = new Set();
export function renderTopFive() {
  const now = Date.now();
  const five = topFive(state.tasks, now);
  renderHeadsUp(five, now);
  $('empty-state').classList.toggle('hidden', five.length > 0);
  $('top-five-list').classList.toggle('hidden', five.length === 0);
  $('top-five-list').replaceChildren(...five.map(task => {
    const card = makeCard(task, { withButtons: true });
    if (!drawnIds.has(task.id)) card.classList.add('task-card-enter'); // only new arrivals slide in
    return card;
  }));
  drawnIds = new Set(five.map(t => t.id));
}
export const isInTopFive = id => topFive(state.tasks).some(t => t.id === id);

// --- All tasks ---
export function openAll() {
  renderAll();
  openSheet('all-sheet', render);
}
export function renderAll() {
  const now = Date.now();
  const five = topFive(state.tasks, now);
  const inFive = new Set(five.map(t => t.id));
  const groups = [
    ['Your top five', five, t => makeCard(t)],
    ['The rest', activeTasks(state.tasks, now).filter(t => !inFive.has(t.id)), t => makeCard(t)],
    ['Snoozed', snoozedTasks(state.tasks, now), t => makeCard(t, { line: `Back ${formatDay(t.snoozed_until, now)}` })]
  ].filter(([, tasks]) => tasks.length);

  $('all-groups').replaceChildren(...groups.map(([name, tasks, make]) => {
    const section = el('section', 'mt-7');
    section.append(el('h3', 'mb-3 font-display text-lg font-bold uppercase tracking-wide text-charcoalInk dark:text-parchment', name));
    const list = el('ul', 'space-y-3');
    list.append(...tasks.map(make));
    section.append(list);
    return section;
  }));
  if (!groups.length) $('all-groups').replaceChildren(el('p', 'mt-8 text-base font-bold text-charcoalInk dark:text-parchment', 'Nothing here yet. Tap Voice Dump or Type to add something.'));
}

// --- Changing one task ---
let editing = null; // { id, asOpened, discard }
const two = n => String(n).padStart(2, '0');
const formNow = () => JSON.stringify([$('edit-title').value.trim(), $('edit-date').value, $('edit-time').value, $('edit-note').value.trim(), $('edit-urgent').checked, $('edit-quick').checked]);

export function openEdit(id) {
  const task = findTask(id);
  if (!task) return;
  const due = task.due_datetime ? new Date(task.due_datetime) : null;
  const hasDue = due && !isNaN(due);
  $('edit-title').value = task.title;
  $('edit-date').value = hasDue ? `${due.getFullYear()}-${two(due.getMonth() + 1)}-${two(due.getDate())}` : '';
  $('edit-time').value = hasDue && !isDayOnly(due) ? `${two(due.getHours())}:${two(due.getMinutes())}` : '';
  $('edit-note').value = noteOf(task);
  $('edit-urgent').checked = Boolean(task.needs_urgent_nudge);
  $('edit-quick').checked = (task.duration_mins || 10) <= 5;
  $('edit-snooze-btn').textContent = isSnoozed(task) ? 'Bring it back' : 'Snooze 3 days';
  $('edit-error').classList.add('hidden');
  showClearWhen();
  editing = { id, asOpened: formNow(), discard: false };
  // Leaving with the phone's Back gesture keeps the changes. Only Cancel throws them away.
  openSheet('edit-sheet', () => {
    if (!editing.discard) saveEdit();
    editing = null;
    render();
  });
}

function showClearWhen() {
  $('edit-clear-when').classList.toggle('hidden', !$('edit-date').value && !$('edit-time').value);
}

function readWhen() {
  const date = $('edit-date').value, time = $('edit-time').value;
  if (!date && !time) return null;
  const [h, m] = (time || '23:59').split(':').map(Number);
  if (date) {
    const [y, mo, d] = date.split('-').map(Number);
    return new Date(y, mo - 1, d, h, m).toISOString();
  }
  const due = new Date();
  due.setHours(h, m, 0, 0);
  if (due < Date.now()) due.setDate(due.getDate() + 1);
  return due.toISOString();
}

function saveEdit() {
  const title = $('edit-title').value.trim();
  const task = findTask(editing.id);
  if (!task || !title || formNow() === editing.asOpened) return;
  const urgent = $('edit-urgent').checked, quick = $('edit-quick').checked;
  const fields = { title, context: $('edit-note').value.trim(), due_datetime: readWhen(), last_interacted_at: Date.now() };
  if (quick !== (task.duration_mins || 10) <= 5) fields.duration_mins = quick ? 5 : 15;
  if (urgent !== Boolean(task.needs_urgent_nudge)) {
    fields.needs_urgent_nudge = urgent;
    // Also move its score, or a task the AI thought was critical would stay red.
    fields.urgency_score = urgent ? 9 : Math.min(5, task.urgency_score || 5);
    if (!urgent) fields.emotional_score = Math.min(6, task.emotional_score || 5);
    fields.base_urgency_score = baseScore(fields.emotional_score ?? task.emotional_score, fields.urgency_score, task.life_score);
  }
  changeTask(editing.id, fields, 'Saved.');
}

export function setUpEditing() {
  $('edit-form').addEventListener('submit', e => {
    e.preventDefault();
    if (!$('edit-title').value.trim()) {
      $('edit-error').classList.remove('hidden');
      $('edit-title').focus();
      return;
    }
    closeSheet();
  });
  $('edit-cancel-btn').addEventListener('click', () => { editing.discard = true; closeSheet(); });
  $('edit-date').addEventListener('change', showClearWhen);
  $('edit-time').addEventListener('change', showClearWhen);
  $('edit-clear-when').addEventListener('click', () => { $('edit-date').value = ''; $('edit-time').value = ''; showClearWhen(); });
  // Changes made on this screen are kept, whichever button leaves it.
  const leaveWith = act => () => {
    if (editing.discard) return;
    const { id } = editing;
    saveEdit();
    editing.discard = true;
    act(id);
    closeSheet();
  };
  $('edit-snooze-btn').addEventListener('click', leaveWith(id => (isSnoozed(findTask(id) || {}) ? wakeTask(id) : snoozeTask(id))));
  $('edit-drop-btn').addEventListener('click', leaveWith(dropTask));
}
