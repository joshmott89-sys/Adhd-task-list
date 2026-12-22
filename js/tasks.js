// Everything that can happen to a task. Each change is saved the moment it is made; screens only follow.
import { commit, newId, state } from './store.js';
import { baseScore, snoozeUntil } from './ranking.js';
import { offerUndo } from './ui.js';

export const findTask = id => state.tasks.find(t => t.id === id);

const putBack = (s, task, index) => {
  if (!s.tasks.some(t => t.id === task.id)) s.tasks.splice(Math.min(index, s.tasks.length), 0, task);
};

export function completeTask(id, onUndo) {
  let task = null, index = -1;
  const winId = newId('win');
  const saved = commit(s => {
    index = s.tasks.findIndex(t => t.id === id);
    if (index === -1) return;
    [task] = s.tasks.splice(index, 1);
    s.completedWins.unshift({ id: winId, title: task.title, category: task.category || 'General Focus', completed_at: Date.now() });
  });
  if (!saved || !task) return false;
  offerUndo('Done. Nice one.', () => {
    commit(s => {
      s.completedWins = s.completedWins.filter(w => w.id !== winId);
      putBack(s, task, index);
    });
    if (onUndo) onUndo();
  });
  return true;
}

export function dropTask(id) {
  let task = null, index = -1;
  const saved = commit(s => {
    index = s.tasks.findIndex(t => t.id === id);
    if (index !== -1) [task] = s.tasks.splice(index, 1);
  });
  if (saved && task) offerUndo('Dropped.', () => commit(s => putBack(s, task, index)));
}

// Changes some fields of one task and offers to change them back.
export function changeTask(id, fields, message) {
  let before = null;
  const saved = commit(s => {
    const task = s.tasks.find(t => t.id === id);
    if (!task) return;
    before = { ...task };
    Object.assign(task, fields);
  });
  if (!saved || !before) return false;
  offerUndo(message, () => commit(s => {
    const at = s.tasks.findIndex(t => t.id === id);
    if (at !== -1) s.tasks[at] = before;
  }));
  return true;
}

export function snoozeTask(id) {
  changeTask(id, { last_interacted_at: Date.now(), snoozed_until: snoozeUntil() }, 'Snoozed for 3 days.');
}
export function wakeTask(id) {
  changeTask(id, { last_interacted_at: Date.now(), snoozed_until: null }, 'It’s back on your list.');
}

// Builds saved tasks from sorted ones (AI or phone). Used inside a commit.
export function addTasks(s, sorted) {
  const now = Date.now();
  const limit = v => Math.min(10, Math.max(1, Number(v) || 5));
  const added = sorted.map(item => ({
    id: newId('tsk'),
    title: item.title,
    context: item.context || '',
    category: item.category || 'General Focus',
    duration_mins: Math.max(1, Math.round(Number(item.duration_mins)) || 10),
    emotional_score: limit(item.emotional_score),
    urgency_score: limit(item.urgency_score),
    life_score: limit(item.life_score),
    base_urgency_score: baseScore(item.emotional_score, item.urgency_score, item.life_score),
    due_datetime: item.due_datetime || null,
    needs_urgent_nudge: Boolean(item.needs_urgent_nudge),
    created_at: now,
    last_interacted_at: now
  }));
  s.tasks.push(...added);
  return added;
}

