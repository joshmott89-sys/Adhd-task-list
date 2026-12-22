// The Install section in Settings: uses Chrome's own install prompt when it offers one,
// otherwise shows the steps.
import { $ } from './ui.js';
import { isIos } from './capture.js';

export function setUpInstall() {
  const section = $('install-section');
  const btn = $('install-app-btn');
  const status = $('install-status');
  const help = $('install-help');
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  if (standalone) { section.classList.add('hidden'); return; }

  let installEvent = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    help.classList.add('hidden');
    status.textContent = 'Installed. Look for FocusFive on your home screen.';
    status.classList.remove('hidden');
  });

  function showManualSteps() {
    const ua = navigator.userAgent;
    let intro, steps;
    if (isIos()) {
      intro = 'On iPhone, add it by hand:';
      steps = ['Tap the Share button (a square with an arrow pointing up).', 'Scroll down and tap “Add to Home Screen”.', 'Tap “Add”.'];
    } else if (/Android/i.test(ua)) {
      intro = 'Your browser is not offering to install right now. Add it by hand:';
      steps = ['Tap the three dots at the top right.', 'Tap “Add to Home screen”.', 'Tap “Install”. If it only offers “Create shortcut”, choose that. It opens the same app.'];
    } else {
      intro = 'Your browser is not offering to install right now.';
      steps = ['Open the browser menu.', 'Choose “Install” or “Add to Home screen”.'];
    }
    status.textContent = intro;
    status.classList.remove('hidden');
    help.innerHTML = '';
    steps.forEach(text => { const li = document.createElement('li'); li.textContent = text; help.appendChild(li); });
    help.classList.remove('hidden');
  }

  btn.addEventListener('click', async () => {
    if (!installEvent) { showManualSteps(); return; }
    const promptEvent = installEvent;
    installEvent = null;
    try {
      promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice && choice.outcome === 'dismissed') {
        status.textContent = 'Not installed. Tap Install app again whenever you like.';
        status.classList.remove('hidden');
      }
    } catch (err) {
      showManualSteps();
    }
  });
}
