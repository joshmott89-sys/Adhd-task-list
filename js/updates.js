// Opening offline, and picking up new versions quietly.
import { isBusy } from './capture.js';
import { sheetIsOpen } from './ui.js';

let ready = false;

export function setUpUpdates() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'new-version-saved') ready = true; });
  const check = () => navigator.serviceWorker.ready.then(reg => reg.active?.postMessage('check-for-new-version')).catch(() => {});
  navigator.serviceWorker.register('./sw.js').then(check).catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    // Switch over as the app is reopened, never in the middle of something.
    if (ready && !isBusy() && !sheetIsOpen()) { location.reload(); return; }
    check();
  });
}
