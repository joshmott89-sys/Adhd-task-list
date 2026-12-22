// Opening offline, and picking up new versions quietly.
import { isBusy } from './capture.js';
import { $, sheetIsOpen } from './ui.js';

let ready = false;
// Screens someone may be half-way through, including choosing a backup file from Settings.
const SCREENS = ['voice-setup-sheet', 'gear-popover', 'wins-modal', 'backup-modal', 'restore-modal', 'survey-invite'];
const midway = () => isBusy() || sheetIsOpen() || SCREENS.some(id => !$(id).classList.contains('hidden'));

export function setUpUpdates() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'new-version-saved') ready = true; });
  const check = () => navigator.serviceWorker.ready.then(reg => reg.active?.postMessage('check-for-new-version')).catch(() => {});
  navigator.serviceWorker.register('./sw.js').then(check).catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    // Switch over as the app is reopened, never in the middle of something.
    if (ready && !midway()) { location.reload(); return; }
    check();
  });
}
