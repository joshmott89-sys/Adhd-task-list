// Backup: a copy of the list saved to the phone, never online. Voice keys are left out.
// The monthly prompt shows in the last 3 days of a month (or 35+ days after the last backup),
// at most once a day, and only when there is something worth saving.
import { state, commit, tidy, getText, setText, DAY_MS } from './store.js';
import { ABOUT_KEY } from './ai.js';
import { $, render, showModal, hideModal, showNotice, sheetIsOpen } from './ui.js';
import { isCapturing, isIos } from './capture.js';

const BACKUP_META_STORAGE = 'focusfive_backup_meta';
const BACKUP_FILE_NAME = 'FocusFive-backup.json';
let pendingRestore = null;

function getBackupMeta() {
  try { return JSON.parse(localStorage.getItem(BACKUP_META_STORAGE) || '{}') || {}; } catch (e) { return {}; }
}
function setBackupMeta(patch) {
  try { localStorage.setItem(BACKUP_META_STORAGE, JSON.stringify({ ...getBackupMeta(), ...patch })); } catch (e) {}
}
function dayKey(t) { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function monthKey(t) { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}`; }
function shortDate(t) {
  try { return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); } catch (e) { return ''; }
}

export function askToKeepStorage() {
  // Asks the browser not to clear this app's data when the phone is low on space. Silent.
  try {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persisted().then(p => { if (!p) navigator.storage.persist(); }).catch(() => {});
    }
  } catch (e) {}
}

function hasDataWorthSaving() {
  return (state.tasks && state.tasks.length > 0) || (state.completedWins && state.completedWins.length > 0);
}

function isBackupDue(now = Date.now()) {
  if (!hasDataWorthSaving()) return false;
  const meta = getBackupMeta();
  if (meta.laterDay === dayKey(now)) return false;
  const d = new Date(now);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const endOfMonth = d.getDate() >= lastDay - 2;
  const last = meta.lastBackupAt || 0;
  if (endOfMonth && (!last || monthKey(last) !== monthKey(now))) return true;
  return !!last && now - last > 35 * DAY_MS;
}

// True on a day that has a backup question, or had one. One question a day is plenty.
export function backupComesFirst(now = Date.now()) {
  const { laterDay, lastBackupAt } = getBackupMeta();
  return isBackupDue(now) || laterDay === dayKey(now) || Boolean(lastBackupAt && dayKey(lastBackupAt) === dayKey(now));
}

function refreshBackupStatus() {
  const el = $('backup-status-line');
  if (!el) return;
  const last = getBackupMeta().lastBackupAt;
  el.textContent = last ? `Last backup: ${shortDate(last)}` : 'No backup yet.';
}

function buildBackupFile() {
  const data = { app: 'FocusFive', version: 1, saved_at: Date.now(), state, about: getText(ABOUT_KEY) };
  return new File([JSON.stringify(data)], BACKUP_FILE_NAME, { type: 'application/json' });
}

// How the file reaches the phone. Chrome on Android refuses to share .json files, yet its canShare()
// says yes, so the share sheet is only for iPhone and iPad. Everything else downloads.
const usesShareSheet = () => {
  try { return isIos() && Boolean(navigator.canShare?.({ files: [buildBackupFile()] })); } catch (e) { return false; }
};
const isAndroid = () => /Android/i.test(navigator.userAgent);
const downloadsPlace = () => (isAndroid() ? 'Downloads on your phone' : 'your Downloads folder');

function download(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = BACKUP_FILE_NAME;
  a.addEventListener('click', e => e.stopPropagation()); // or Settings would take it as a tap outside and close
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Always says what happened. The app can hand the file over but cannot see it arrive, so it says
// "sent" and where to look, never "saved". Returns true once the file has been handed over.
async function saveBackup() {
  try {
    if (usesShareSheet()) {
      await navigator.share({ files: [buildBackupFile()], title: 'FocusFive backup' });
      showNotice('Backup sent to the place you picked. It is called FocusFive-backup.');
    } else {
      download(buildBackupFile());
      showNotice(`Backup sent to ${downloadsPlace()}. Look for FocusFive-backup.`);
    }
  } catch (err) {
    showNotice(err?.name === 'AbortError'
      ? 'No backup made, because it was closed before a place was picked. Tap Save backup to try again.'
      : 'The backup did not work, so nothing was saved. Your tasks are still here. Please try again.');
    return false;
  }
  setBackupMeta({ lastBackupAt: Date.now(), laterDay: null });
  refreshBackupStatus();
  return true;
}

function anotherScreenIsOpen() {
  return ['voice-setup-sheet', 'wins-modal', 'restore-modal', 'survey-invite'].some(id => {
    const el = $(id); return el && !el.classList.contains('hidden');
  }) || sheetIsOpen() || isCapturing();
}

export function maybeShowBackupPrompt() {
  if (!isBackupDue() || anotherScreenIsOpen()) return;
  $('backup-modal-title').textContent = 'Let’s save a backup';
  $('backup-modal-yes').disabled = false;
  showModal('backup-modal');
}

function readBackupFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data || data.app !== 'FocusFive' || !tidy(data.state)) throw new Error('bad');
      pendingRestore = data;
      const n = data.state.tasks.length;
      $('restore-modal-text').textContent =
        `This backup is from ${shortDate(data.saved_at)} and has ${n} task${n === 1 ? '' : 's'}. It replaces what is on this phone now.`;
      showModal('restore-modal');
    } catch (e) {
      const el = $('backup-status-line');
      if (el) el.textContent = 'That file is not a FocusFive backup.';
    }
  };
  reader.readAsText(file);
}

function applyRestore() {
  const data = pendingRestore; pendingRestore = null;
  if (!data) return;
  // Words and voice notes that arrived since the backup are kept.
  const saved = commit(s => {
    const waiting = s.pendingDumps, sorted = s.sortedNotes;
    Object.assign(s, tidy(data.state), { pendingDumps: waiting, sortedNotes: sorted });
  });
  if (!saved) return;
  if (typeof data.about === 'string') {
    setText(ABOUT_KEY, data.about);
    $('user-context-input').value = data.about;
  }
  render();
  const el = $('backup-status-line');
  if (el) el.textContent = 'Restored. Your tasks are back.';
}

export function setUpBackup() {
  const shares = usesShareSheet();
  $('backup-where').textContent = shares
    ? 'Saves to your phone, not online. Each backup replaces the last one.'
    : `Saves to ${downloadsPlace()}, not online. To restore, pick the newest file called FocusFive-backup.`;
  $('backup-modal-hint').textContent = shares
    ? 'If your phone asks, pick “Save to Files”.'
    : `It goes in ${downloadsPlace()}. If you are asked to download it again, say yes.`;
  refreshBackupStatus();
  $('backup-save-btn').addEventListener('click', saveBackup);
  $('backup-restore-btn').addEventListener('click', () => {
    $('backup-file-input').value = '';
    $('backup-file-input').click();
  });
  $('backup-file-input').addEventListener('change', e => { if (e.target.files[0]) readBackupFile(e.target.files[0]); });
  $('backup-modal-yes').addEventListener('click', async () => {
    const btn = $('backup-modal-yes');
    btn.disabled = true;
    const ok = await saveBackup();
    btn.disabled = false;
    if (ok) hideModal('backup-modal'); // the message on screen says where it went
  });
  $('backup-modal-later').addEventListener('click', () => { setBackupMeta({ laterDay: dayKey(Date.now()) }); hideModal('backup-modal'); });
  $('restore-modal-yes').addEventListener('click', () => { hideModal('restore-modal'); applyRestore(); });
  $('restore-modal-cancel').addEventListener('click', () => { pendingRestore = null; hideModal('restore-modal'); });
}
