// Quick jobs: one task of five minutes or less at a time, with a five-minute and a one-hour timer.
import { state } from './store.js';
import { activeTasks } from './ranking.js';
import { $, render, showNotice } from './ui.js';
import { completeTask } from './tasks.js';
import { detailLine, stampDone } from './list.js';
import { timers, secondsLeft, isRunning, start, pause, reset, setOpen, addWins, finished, LENGTH } from './timers.js';
import { playDrum } from './sound.js';

const RING = 238.76;
let skipped = new Set();
let ticker = null;

function nextJob() {
  const quick = activeTasks(state.tasks).filter(t => (t.duration_mins || 10) <= 5);
  const left = quick.filter(t => !skipped.has(t.id));
  if (left.length) return left[0];
  skipped.clear();
  return quick[0] || null;
}

function spinNeedle() {
  const needle = $('hop-compass-needle');
  needle.classList.remove('seeking');
  void needle.getBoundingClientRect();
  needle.classList.add('seeking');
}

export function renderClocks() {
  const clock = secs => [Math.floor(secs / 60), String(secs % 60).padStart(2, '0')];
  const [h, s] = clock(secondsLeft('session'));
  $('hop-session-clock').textContent = `${String(h).padStart(2, '0')}:${s}`;
  $('hop-timer-toggle-btn').textContent = isRunning('session') ? 'Pause' : 'Start';
  const sprint = secondsLeft('sprint');
  $('hop-sprint-clock').textContent = clock(sprint).join(':');
  $('hop-sprint-ring-circle').style.strokeDashoffset = String(RING * (1 - sprint / LENGTH.sprint));
}

function onTick() {
  for (const { name, late } of finished()) {
    if (!late) playDrum();
    else showNotice(name === 'sprint' ? 'Your five minutes finished while the phone was away.' : 'Your hour finished while the phone was away.');
  }
  renderClocks();
  keepTicking();
}
// Call after starting or stopping a timer, and whenever the app comes back to the front.
export function keepTicking() {
  const wanted = isRunning('session') || isRunning('sprint');
  if (wanted && !ticker) ticker = setInterval(onTick, 500);
  if (!wanted && ticker) { clearInterval(ticker); ticker = null; }
}
export function catchUpClocks() { onTick(); }

export function renderQuick() {
  $('hop-session-wins').textContent = timers.wins;
  renderClocks();
  const card = $('hop-active-card');
  if (card.dataset.done) return; // the stamp is still showing
  const job = nextJob();
  card.classList.toggle('hidden', !job);
  $('hop-empty-card').classList.toggle('hidden', Boolean(job));
  if (!job) return;
  card.dataset.taskId = job.id;
  $('hop-task-title').textContent = job.title;
  $('hop-task-context').textContent = detailLine(job);
}

function finishJob() {
  const card = $('hop-active-card');
  if (card.dataset.done || !completeTask(card.dataset.taskId, () => { addWins(-1); clearStamp(); })) return;
  card.dataset.done = '1';
  addWins(1);
  stampDone(card);
  spinNeedle();
  if (!isRunning('session')) start('session');
  reset('sprint');
  start('sprint');
  keepTicking();
  setTimeout(() => { clearStamp(); render(); }, 420);
}
function clearStamp() {
  const card = $('hop-active-card');
  delete card.dataset.done;
  card.querySelector('.cleared-ink-stamp')?.remove();
}

export function toggleQuick(open = !timers.open) {
  setOpen(open);
  if (open) { reset('sprint'); spinNeedle(); }
  render();
}

export function setUpQuick() {
  $('toggle-hop-btn').addEventListener('click', () => toggleQuick());
  $('hop-exit-empty-btn').addEventListener('click', () => toggleQuick(false));
  $('hop-done-btn').addEventListener('click', finishJob);
  $('hop-skip-btn').addEventListener('click', () => {
    skipped.add($('hop-active-card').dataset.taskId);
    spinNeedle();
    reset('sprint');
    if (isRunning('session')) start('sprint');
    keepTicking();
    render();
  });
  $('hop-timer-toggle-btn').addEventListener('click', () => {
    if (isRunning('session')) pause('session'); else start('session');
    keepTicking();
    renderClocks();
  });
  $('hop-timer-reset-btn').addEventListener('click', () => { reset('session'); reset('sprint'); keepTicking(); renderClocks(); });
  $('hop-sprint-ring-btn').addEventListener('click', () => {
    const wasRunning = isRunning('sprint');
    reset('sprint');
    if (!wasRunning) start('sprint');
    keepTicking();
    renderClocks();
  });
}
