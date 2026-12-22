// Guided voice setup: one screen, three steps, free keys only.
import { GEMINI_KEY, GROQ_KEY, hasGemini, hasGroq, testGeminiKey, testGroqKey } from './ai.js';
import { getText, setText } from './store.js';
import { $ } from './ui.js';
import { openTyping, phoneCanListen, sortNotes } from './capture.js';

const SKIPPED_KEY = 'focusfive_voice_setup_skipped';
export const setupWasSkipped = () => getText(SKIPPED_KEY) === '1';

const VOICE_PROVIDERS = {
  gemini: {
    storage: GEMINI_KEY,
    title: 'Set up voice',
    intro: 'Voice notes are sorted by Google’s AI. You need a free key from Google. It takes about two minutes and never asks for a card.',
    openLabel: 'Open Google',
    url: 'https://aistudio.google.com/apikey',
    step1: 'Tap the button and sign in with any Google account.',
    step2: 'On the Google page, tap “Create API key”, then tap “Copy”.',
    privacy: 'To sort them, your voice notes, typed brain-dumps and About-me note are sent to Google. On the free plan Google may use them to improve its products. Your task list stays on this phone.',
    test: testGeminiKey
  },
  groq: {
    storage: GROQ_KEY,
    title: 'Add a spare key',
    intro: 'A spare key keeps voice working if Google is busy or its free limit runs out. It’s a second free key, from a company called Groq. No card needed.',
    openLabel: 'Open Groq',
    url: 'https://console.groq.com/keys',
    step1: 'Tap the button and sign in. A Google account works here too.',
    step2: 'On the Groq page, tap “Create API Key”, give it any name, then tap “Copy”.',
    privacy: 'With a spare key, some voice notes, brain-dumps and your About-me note are sent to Groq instead of Google. Groq’s terms say it does not train its AI on them. Your task list stays on this phone.',
    test: testGroqKey
  }
};
let setupProvider = 'gemini';

export function openVoiceSetup(which) {
  setupProvider = which;
  const p = VOICE_PROVIDERS[which];
  $('voice-setup-title').textContent = p.title;
  $('voice-setup-intro').textContent = p.intro;
  $('voice-setup-step1').textContent = p.step1;
  $('voice-setup-step2').textContent = p.step2;
  $('voice-setup-open-label').textContent = p.openLabel;
  $('voice-setup-open-btn').href = p.url;
  $('voice-setup-privacy').textContent = p.privacy;
  $('voice-setup-key-input').value = '';
  setSetupStatus('', '');
  $('voice-setup-steps').classList.remove('hidden');
  $('voice-setup-done').classList.add('hidden');
  $('gear-popover').classList.add('hidden');
  const sheet = $('voice-setup-sheet');
  sheet.classList.remove('hidden');
  sheet.scrollTop = 0;
  $('voice-setup-title').focus();
}

export function closeVoiceSetup(skipped) {
  $('voice-setup-sheet').classList.add('hidden');
  if (skipped && setupProvider === 'gemini' && !hasGemini()) {
    setText(SKIPPED_KEY, '1');
    if (!phoneCanListen()) openTyping('No problem. Type here, or use the mic on your keyboard.');
  }
  refreshVoiceSettings();
}

function setSetupStatus(kind, message) {
  const el = $('voice-setup-status');
  el.textContent = message;
  el.dataset.kind = kind;
  el.classList.toggle('hidden', !message);
}

async function checkAndSaveSetupKey() {
  const p = VOICE_PROVIDERS[setupProvider];
  const input = $('voice-setup-key-input');
  const key = input.value.replace(/\s+/g, '');
  if (key.length < 20) {
    setSetupStatus('error', 'That does not look like a key yet. Go back to the other page, tap Copy, then tap Paste my key.');
    return;
  }
  const btn = $('voice-setup-check-btn');
  btn.disabled = true;
  setSetupStatus('busy', 'Checking your key…');
  let verdict = 'unknown';
  try { verdict = await p.test(key); } catch (err) { verdict = 'unknown'; }
  btn.disabled = false;

  if (verdict === 'bad') {
    setSetupStatus('error', 'That key did not work. Copy it again from the other page, then tap Paste my key.');
    return;
  }
  if (!setText(p.storage, key)) {
    setSetupStatus('error', 'This phone would not save the key. Check that private browsing is off, then try again.');
    return;
  }
  input.value = '';
  $('voice-setup-steps').classList.add('hidden');
  $('voice-setup-done-title').textContent = setupProvider === 'gemini' ? 'Voice is ready' : 'Spare key is ready';
  $('voice-setup-done-text').textContent = verdict === 'ok'
    ? (setupProvider === 'gemini'
        ? 'Tap Voice Dump, say what is on your mind, then tap Done. Your tasks appear sorted.'
        : 'If Google cannot sort a voice note, the spare key takes over on its own.')
    : 'Saved. The key could not be checked right now, so it will be tested on your next voice note.';
  $('voice-setup-done').classList.remove('hidden');
  $('voice-setup-done-btn').focus();
  refreshVoiceSettings();
  sortNotes();
}

async function pasteSetupKey() {
  const input = $('voice-setup-key-input');
  try {
    const text = await navigator.clipboard.readText();
    if (text && text.trim()) {
      input.value = text.trim();
      checkAndSaveSetupKey();
      return;
    }
  } catch (err) {}
  input.focus();
  setSetupStatus('busy', 'Press and hold in the box, tap Paste, then tap Check and save.');
}

export function refreshVoiceSettings() {
  const hasMain = hasGemini();
  const hasBackup = hasGroq();
  $('voice-status-line').textContent = hasMain
    ? (hasBackup ? 'Voice is ready, with a spare key.' : 'Voice is ready.')
    : (hasBackup ? 'Voice runs on the spare key only.' : 'Voice is not set up yet.');
  $('voice-setup-open-settings-btn').textContent = hasMain ? 'Change key' : 'Set up voice';
  $('voice-remove-btn').classList.toggle('hidden', !hasMain);
  $('voice-backup-btn').textContent = hasBackup ? 'Remove spare key' : 'Add spare key';
}

export function setUpVoiceSettings() {
  refreshVoiceSettings();
  $('voice-setup-open-settings-btn').addEventListener('click', () => openVoiceSetup('gemini'));
  $('voice-backup-btn').addEventListener('click', () => {
    if (!hasGroq()) return openVoiceSetup('groq');
    setText(GROQ_KEY, '');
    refreshVoiceSettings();
  });
  $('voice-remove-btn').addEventListener('click', () => { setText(GEMINI_KEY, ''); refreshVoiceSettings(); });
  $('voice-setup-close-btn').addEventListener('click', () => closeVoiceSetup(true));
  $('voice-setup-done-btn').addEventListener('click', () => closeVoiceSetup(false));
  $('voice-setup-paste-btn').addEventListener('click', pasteSetupKey);
  $('voice-setup-check-btn').addEventListener('click', checkAndSaveSetupKey);
  $('voice-setup-key-input').addEventListener('paste', () => setTimeout(checkAndSaveSetupKey, 60));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('voice-setup-sheet').classList.contains('hidden')) closeVoiceSetup(true);
  });
}
