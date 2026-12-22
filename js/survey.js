// A short survey, one question at a time. Answers stay on this phone. They leave only when the
// person sends them, through the phone's own share screen, to whoever they pick there.
import { state } from './store.js';
import { SURVEY } from './survey-questions.js';
import { readSurvey, changeSurvey, mayInvite, noteInvite, neverInvite, answerTo, answered, writeMessage } from './survey-answers.js';
import { backupComesFirst } from './backup.js';
import { isBusy } from './capture.js';
import { timers } from './timers.js';
import { $, el, showModal, hideModal, showNotice, openSheet, closeSheet, sheetIsOpen } from './ui.js';

const QUIET_MS = 4000; // how long the screen must sit untouched before the popup may appear
const questions = SURVEY.questions;
const read = () => readSurvey(SURVEY.id);

function change(fn) {
  const saved = changeSurvey(SURVEY.id, fn);
  if (!saved) showNotice('Your phone is out of space, so that was not saved. Free up some space and try again.');
  return saved;
}

// --- The popup ---
const isDue = () => mayInvite(read(), { hasTasks: state.tasks.length + state.completedWins.length > 0, backupToday: backupComesFirst() });
const inTheMiddle = () => document.hidden || isBusy() || sheetIsOpen() || timers.open
  || Boolean(document.querySelector('[role="dialog"]:not(.hidden)'))
  || ['gear-popover', 'undo-toast', 'notice-toast'].some(id => !$(id).classList.contains('hidden'));

let lastTouch = 0;
let watch = null;
// Waits for a pause, so it never lands under a finger or on top of a thought.
export function inviteWhenQuiet() {
  clearInterval(watch);
  if (!isDue()) return;
  lastTouch = Date.now();
  watch = setInterval(() => {
    if (Date.now() - lastTouch < QUIET_MS || inTheMiddle()) return;
    clearInterval(watch);
    if (!isDue()) return;
    const begun = answered(read(), questions).length > 0;
    $('survey-invite-title').textContent = begun ? 'Finish your answers?' : 'Got a minute?';
    $('survey-invite-text').textContent = begun
      ? 'Your answers so far are still here. Pick up where you stopped.'
      : `Josh has ${questions.length} quick questions about how this app could help you more. You can skip any of them.`;
    changeSurvey(SURVEY.id, noteInvite);
    showModal('survey-invite');
  }, 500);
}

// --- The questions ---
let step = 0; // a question's place, or questions.length for the last screen
let justSent = false;
let fixing = false; // changing one answer from the last screen, then straight back to it

export function openSurvey() {
  const survey = read();
  const begun = answered(survey, questions).length > 0;
  step = !begun ? 0 : survey.sentAt ? questions.length : Math.min(survey.at || 0, questions.length);
  fixing = false;
  justSent = false;
  $('gear-popover').classList.add('hidden');
  drawStep();
  openSheet('survey-sheet', () => {
    refreshSettings();
    const now = read();
    if (!now.sentAt && answered(now, questions).length) showNotice('Your answers are saved on this phone. Finish any time from Settings.');
  });
  focusTitle();
}

function goTo(next) {
  clearTimeout(moving);
  step = next;
  changeSurvey(SURVEY.id, s => { s.at = step; });
  drawStep();
  $('survey-sheet').scrollTop = 0;
  focusTitle();
}
const focusTitle = () => $(step < questions.length ? 'survey-ask' : 'survey-end-title').focus();

function drawStep() {
  const asking = step < questions.length;
  $('survey-question').classList.toggle('hidden', !asking);
  $('survey-end').classList.toggle('hidden', asking);
  $('survey-place').textContent = asking ? `${step + 1} of ${questions.length}` : 'Last step';
  $('survey-bar').style.width = `${Math.round(((step + (asking ? 1 : 0)) / questions.length) * 100)}%`;
  $('survey-close-btn').textContent = asking ? 'Finish later' : 'Close';
  $('survey-top').classList.toggle('hidden', !asking && justSent);
  if (asking) drawQuestion(questions[step]); else drawEnd();
}

const TICK_SHOWS_MS = 350;
let moving = null;
let tapped = false;
function moveOn() {
  const next = fixing ? questions.length : step + 1;
  fixing = false;
  goTo(next);
}
function moveOnSoon() {
  clearTimeout(moving);
  moving = setTimeout(() => { if (sheetIsOpen()) moveOn(); }, TICK_SHOWS_MS);
}

function drawQuestion(q) {
  clearTimeout(moving);
  tapped = false;
  const picked = answerTo(read(), q);
  $('survey-ask').textContent = q.ask;
  $('survey-hint').textContent = q.kind === 'few' ? `Pick up to ${['', 'one', 'two', 'three'][q.upTo] || q.upTo}.` : q.kind === 'words' ? 'Type here, or use the mic on your keyboard.' : 'Pick one.';
  $('survey-back-btn').classList.toggle('hidden', step === 0 || fixing);
  if (q.kind === 'words') {
    const box = el('textarea', 'field resize-none');
    box.rows = 5;
    box.maxLength = 1000;
    box.value = picked.join('\n');
    box.setAttribute('aria-labelledby', 'survey-ask');
    box.addEventListener('input', () => save(q, box.value.trim() ? [box.value] : []));
    $('survey-choices').replaceChildren(box);
  } else {
    $('survey-choices').replaceChildren(...q.options.map(words => {
      const row = el('label', 'survey-choice');
      const input = el('input');
      input.type = q.kind === 'one' ? 'radio' : 'checkbox';
      input.name = 'survey-choice';
      input.value = words;
      input.checked = picked.includes(words);
      input.addEventListener('change', () => pick(q));
      // One tap answers and moves on. Arrow keys only choose, so they can pass over an answer.
      if (q.kind === 'one') row.addEventListener('pointerup', () => { tapped = true; });
      if (q.kind === 'one') input.addEventListener('click', () => { if (tapped) moveOnSoon(); });
      row.append(input, el('span', '', words));
      return row;
    }));
  }
  refreshChoices(q);
}

const ticks = () => [...$('survey-choices').querySelectorAll('input')];
function pick(q) { save(q, ticks().filter(i => i.checked).map(i => i.value)); }
function save(q, words) {
  change(s => { s.answers[q.id] = words; s.sentAt = null; });
  refreshChoices(q);
}
function refreshChoices(q) {
  const picked = answerTo(read(), q);
  if (q.kind === 'few') for (const i of ticks()) i.disabled = !i.checked && picked.length >= q.upTo;
  $('survey-next-btn').textContent = fixing ? 'Done' : picked.length ? 'Next' : 'Skip this one';
  $('survey-next-btn').classList.toggle('is-ready', fixing || picked.length > 0);
}

// --- The last screen: exactly what will be sent ---
function drawEnd() {
  const survey = read();
  const given = answered(survey, questions);
  $('survey-thanks').classList.toggle('hidden', !justSent);
  $('survey-review').classList.toggle('hidden', justSent);
  $('survey-end-title').textContent = given.length ? 'Send it to Josh?' : 'Nothing to send';
  $('survey-end-text').textContent = given.length
    ? 'Nothing leaves this phone until you send it. Your phone will ask where it goes: pick your messages with Josh.'
    : 'You skipped every question, and that is fine. Come back any time from Settings.';
  for (const id of ['survey-send-part', 'survey-delete-btn']) $(id).classList.toggle('hidden', !given.length);
  $('survey-answers').replaceChildren(...given.map(q => {
    const row = el('button', 'survey-answer');
    row.type = 'button';
    row.append(el('span', 'survey-answer-ask', q.ask), ...answerTo(survey, q).map(a => el('span', 'survey-answer-words', a)));
    row.addEventListener('click', () => { fixing = true; goTo(questions.indexOf(q)); });
    const item = el('li');
    item.append(row);
    return item;
  }));
}

async function copyInstead(text) {
  try { await navigator.clipboard.writeText(text); } catch (e) { return false; }
  showNotice('Copied. Open your messages to Josh, press and hold in the box, then tap Paste.');
  return true;
}
async function send() {
  const text = writeMessage(read(), questions);
  let gone = false;
  try {
    if (!navigator.share) gone = await copyInstead(text);
    else { await navigator.share({ text }); gone = true; }
  } catch (e) {
    if (e.name === 'AbortError') return; // changed their mind on the share screen
    gone = await copyInstead(text);
  }
  if (!gone) { showNotice('Your phone would not open its share screen. Your answers are still saved. Try again in a moment.'); return; }
  changeSurvey(SURVEY.id, s => { s.sentAt = Date.now(); });
  justSent = true;
  drawStep();
  $('survey-sheet').scrollTop = 0;
  $('survey-thanks-title').focus();
}

// --- Settings ---
function refreshSettings() {
  const survey = read();
  const some = answered(survey, questions).length > 0;
  $('survey-status-line').textContent = survey.sentAt ? 'Thanks for your answers.' : some ? 'Your answers are saved, not sent.' : `${questions.length} quick questions from Josh.`;
  $('survey-open-btn').textContent = survey.sentAt ? 'See or send again' : some ? 'Finish your answers' : 'Answer them';
}

export function setUpSurvey() {
  if (!read().firstSeen) changeSurvey(SURVEY.id, s => { s.firstSeen = Date.now(); });
  refreshSettings();
  for (const type of ['pointerdown', 'keydown', 'scroll']) document.addEventListener(type, () => { lastTouch = Date.now(); }, { capture: true, passive: true });

  $('survey-invite-yes').addEventListener('click', () => { hideModal('survey-invite'); openSurvey(); });
  $('survey-invite-later').addEventListener('click', () => hideModal('survey-invite'));
  $('survey-invite-no').addEventListener('click', () => {
    changeSurvey(SURVEY.id, neverInvite);
    hideModal('survey-invite');
    showNotice('No problem. The questions are in Settings if you ever want them.');
  });
  $('survey-open-btn').addEventListener('click', openSurvey);
  $('survey-close-btn').addEventListener('click', closeSheet);
  $('survey-done-btn').addEventListener('click', closeSheet);
  $('survey-next-btn').addEventListener('click', moveOn);
  for (const id of ['survey-back-btn', 'survey-end-back-btn']) $(id).addEventListener('click', () => goTo(step - 1));
  $('survey-send-btn').addEventListener('click', send);
  $('survey-delete-btn').addEventListener('click', () => {
    if (!window.confirm('Delete your answers from this phone?')) return;
    if (!change(s => { s.answers = {}; s.at = 0; neverInvite(s); })) return;
    closeSheet();
  });
}
