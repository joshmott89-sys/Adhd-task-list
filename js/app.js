// FocusFive: starts the app and joins the parts together.
//   store.js     the saved list            capture.js      typing, talking, sorting
//   tasks.js     changes to tasks          voice-notes.js  recordings waiting on the phone
//   ranking.js   which five, what order    ai.js           free AI services
//   dates.js     reading and showing dates parser.js       splitting words with no AI
//   list.js      cards, all tasks, editing quick.js        quick jobs and timers
//   survey.js    a few questions, now and then; the words are in survey-questions.js
import { state, commit, load, reload, whenSaveFails, getText, setText, STORAGE_KEY } from './store.js';
import { $, onRender, render, showNotice, runUndo, closeSheet } from './ui.js';
import { renderTopFive, renderAll, openAll, dismissHeadsUp, setUpEditing } from './list.js';
import { renderQuick, setUpQuick, toggleQuick, catchUpClocks } from './quick.js';
import { timers, restoreTimers } from './timers.js';
import { renderWinsButton, setUpWins } from './wins.js';
import { ABOUT_KEY } from './ai.js';
import { setUpCapture, startVoice, finishWaiting, sortNotes, refreshNotesStrip } from './capture.js';
import { setUpVoiceSettings } from './setup.js';
import { setUpBackup, maybeShowBackupPrompt, askToKeepStorage } from './backup.js';
import { setUpSurvey, inviteWhenQuiet } from './survey.js';
import { setUpInstall } from './install-settings.js';
import { setUpUpdates } from './updates.js';
import './install-button.js';

function applyTheme() {
  document.documentElement.classList.toggle('dark', state.darkMode);
  document.querySelector('meta[name="theme-color"]').content = state.darkMode ? '#111827' : '#F7F2E7';
}

onRender(() => {
  applyTheme();
  renderWinsButton();
  const quick = timers.open;
  $('hop-stage').classList.toggle('hidden', !quick);
  $('top-five-subheader').classList.toggle('hidden', quick);
  $('hop-btn-label').textContent = quick ? 'Back to five' : 'Quick jobs';
  $('toggle-hop-btn').classList.toggle('is-on', quick);
  if (quick) {
    for (const id of ['top-five-list', 'empty-state', 'reminder-banner']) $(id).classList.add('hidden');
    renderQuick();
  } else {
    renderTopFive();
  }
  if (!$('all-sheet').classList.contains('hidden')) renderAll();
});

function setUpSettings() {
  const panel = $('gear-popover');
  $('theme-toggle-btn').addEventListener('click', () => { commit(s => { s.darkMode = !s.darkMode; }); applyTheme(); });
  $('gear-menu-btn').addEventListener('click', e => { e.stopPropagation(); panel.classList.toggle('hidden'); });
  $('close-gear-btn').addEventListener('click', () => panel.classList.add('hidden'));
  document.addEventListener('click', e => { if (!panel.contains(e.target)) panel.classList.add('hidden'); });

  const about = $('user-context-input');
  about.value = getText(ABOUT_KEY);
  about.addEventListener('input', () => $('user-context-saved').classList.add('hidden'));
  about.addEventListener('change', () => { if (setText(ABOUT_KEY, about.value.trim())) $('user-context-saved').classList.remove('hidden'); });
}

// Brings the screen up to date without waiting for a restart: snoozed tasks return, days roll over,
// and anything saved by another window appears.
function comeBack() {
  reload();
  catchUpClocks();
  render();
  sortNotes();
}

const how = load();
whenSaveFails(() => showNotice('Your phone is out of space, so that was not saved. Free up some space and try again.'));
restoreTimers();
const wants = new URLSearchParams(location.search);
// Acted on once. Left in place, a later refresh would start the microphone by itself.
if (location.search) history.replaceState(history.state, '', location.pathname);

setUpCapture();
setUpEditing();
setUpQuick();
setUpWins();
setUpSettings();
setUpVoiceSettings();
setUpBackup();
setUpInstall();
setUpSurvey();
$('undo-action-btn').addEventListener('click', runUndo);
$('open-all-btn').addEventListener('click', openAll);
$('all-close-btn').addEventListener('click', closeSheet);
$('dismiss-reminder-btn').addEventListener('click', dismissHeadsUp);

if (wants.get('mode') === 'power') toggleQuick(true);
catchUpClocks();
render();
refreshNotesStrip();
finishWaiting();
askToKeepStorage();

if (how === 'recovered') showNotice('Your saved list was damaged, so the last good copy is back. Check your newest task is here.');
if (how === 'damaged') showNotice('Your saved list could not be read. It has been set aside, not deleted. You can restore a backup in Settings.');

if (wants.get('action') === 'voice') startVoice();
else { setTimeout(maybeShowBackupPrompt, 1500); inviteWhenQuiet(); }

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  comeBack();
  setTimeout(maybeShowBackupPrompt, 800);
  inviteWhenQuiet();
});
window.addEventListener('storage', e => { if (e.key === STORAGE_KEY || e.key === null) { reload(); render(); } });
window.addEventListener('online', () => sortNotes());
setInterval(() => { if (!document.hidden) render(); }, 60000);

setUpUpdates();
