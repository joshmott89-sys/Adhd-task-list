// Which tasks are shown, in what order, and how they look.
import { DAY_MS, SNOOZE_DAYS } from './store.js';
import { dueMs, daysBetween } from './dates.js';

export const WAITING_DAYS = 5;
const MAX_WAITING_CARDS = 2;

function score(value) { return Math.min(10, Math.max(1, Number(value) || 5)); }

export function baseScore(emotional, urgency, life) {
  return Math.round((score(emotional) * 0.35 + score(urgency) * 0.40 + score(life) * 0.25) * 10);
}

export function isSnoozed(task, now = Date.now()) {
  return Boolean(task.snoozed_until) && task.snoozed_until > now;
}

// Days since the task was last touched. The count starts again when a snooze ends,
// and a task with a due date is not "waiting" until that date has passed.
export function daysWaiting(task, now = Date.now()) {
  const from = Math.max(task.last_interacted_at || task.created_at, task.snoozed_until || 0, dueMs(task) || 0);
  return Math.floor(Math.max(0, now - from) / DAY_MS);
}

function ownScore(task, now) {
  const due = dueMs(task);
  const soon = due !== null && due - now <= DAY_MS ? 15 : 0;
  return (task.base_urgency_score || baseScore(task.emotional_score, task.urgency_score, task.life_score)) + soon;
}

// Red is only for what the task itself says: urgent, due today, overdue, or scored very high. Never for age.
export function isPressing(task, now = Date.now()) {
  const due = dueMs(task);
  return Boolean(task.needs_urgent_nudge)
    || (due !== null && daysBetween(now, due) <= 0)
    || ownScore(task, now) >= 85;
}

export function tierOf(task, now = Date.now()) {
  if (daysWaiting(task, now) >= WAITING_DAYS) return 'waiting';
  return isPressing(task, now) ? 'pressing' : 'standard';
}

// Pressing first, then by the task's own score. Age never lifts a task up this order.
function byImportance(now) {
  const rank = t => (tierOf(t, now) === 'pressing' ? 1000 : 0) + ownScore(t, now);
  return (a, b) => rank(b) - rank(a) || a.created_at - b.created_at;
}

// Age only helps an old task earn a place in the five, so nothing is forgotten at the bottom.
function placeScore(task, now) {
  const days = daysWaiting(task, now);
  return ownScore(task, now) + days * 8 + (days >= WAITING_DAYS ? 30 : 0) + (isPressing(task, now) ? 60 : 0);
}

export function activeTasks(tasks, now = Date.now()) {
  return tasks.filter(t => !isSnoozed(t, now)).sort(byImportance(now));
}

export function snoozedTasks(tasks, now = Date.now()) {
  return tasks.filter(t => isSnoozed(t, now)).sort((a, b) => a.snoozed_until - b.snoozed_until);
}

export function topFive(tasks, now = Date.now()) {
  const ranked = activeTasks(tasks, now).sort((a, b) => placeScore(b, now) - placeScore(a, now) || a.created_at - b.created_at);
  const waiting = ranked.filter(t => tierOf(t, now) === 'waiting');
  const fresh = ranked.filter(t => tierOf(t, now) !== 'waiting');
  const waitingSlots = Math.max(MAX_WAITING_CARDS, 5 - fresh.length);
  const chosen = new Set([...waiting.slice(0, waitingSlots), ...fresh].map(t => t.id));
  return ranked.filter(t => chosen.has(t.id)).slice(0, 5).sort(byImportance(now));
}

export function snoozeUntil(now = Date.now()) { return now + SNOOZE_DAYS * DAY_MS; }

export function weekStart(now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // back to Monday
  return d.getTime();
}
