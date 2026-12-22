// Getting thoughts in: typing, talking and recording.
// The rule everywhere: words and recordings are saved first and sorted second. They leave the
// "waiting" pile in the same save that adds their tasks, so nothing falls between the two.
import { state, commit, newId, getText, setText } from './store.js';
import { sortText, sortVoice, hasAnyKey } from './ai.js';
import { saveNote, deleteNote, allNotes, isStuck } from './voice-notes.js';
import { addTasks } from './tasks.js';
import { toSpeechWav, getAudioCtx } from './sound.js';
import { isInTopFive } from './list.js';
import { $, render, showNotice } from './ui.js';
import { openVoiceSetup, setupWasSkipped } from './setup.js';

const DRAFT_KEY = 'focusfive_draft';       // what is in the typing box
const LIVE_KEY = 'focusfive_live_words';   // what has been heard so far while listening

let sorting = 0;
function setSorting(change) {
  sorting += change;
  $('sorting-line').classList.toggle('hidden', sorting === 0);
}

function sayWhereTheyWent(added) {
  const hidden = added.filter(t => !isInTopFive(t.id)).length;
  if (hidden) showNotice(`Added ${added.length === 1 ? 'your task' : `${added.length} tasks`}. Tap All tasks to see everything.`);
}

const WHY_PHONE_SORTED = {
  network: 'No internet, so your phone split that up. Tap a task to change it.',
  busy: 'Google’s AI is busy, so your phone split that up. Tap a task to change it.',
  limit: 'Today’s free AI limit is used up, so your phone split that up. Tap a task to change it.',
  auth: 'Your voice key is not working, so your phone split that up. Settings can fix the key.',
  model: 'Google has changed its AI, so your phone split that up. The app needs an update.',
  bad: 'The AI could not sort that one, so your phone split it up. Tap a task to change it.'
};

// --- Words, typed or heard ---
// Returns false if the phone would not save them.
function takeIn(words) {
  const dump = { id: newId('dump'), text: words, created_at: Date.now() };
  if (!commit(s => s.pendingDumps.push(dump))) return false;
  sortDump(dump);
  return true;
}

const inHand = new Set();
async function sortDump(dump) {
  if (inHand.has(dump.id)) return;
  inHand.add(dump.id);
  setSorting(1);
  let result;
  try { result = await sortText(dump.text); } catch (e) { result = { tasks: [] }; }
  let added = [], mine = false;
  const saved = commit(s => {
    // If another window sorted these words first, its tasks stand.
    mine = s.pendingDumps.some(d => d.id === dump.id);
    if (!mine) return;
    s.pendingDumps = s.pendingDumps.filter(d => d.id !== dump.id);
    if (result.tasks.length) added = addTasks(s, result.tasks);
  });
  inHand.delete(dump.id);
  setSorting(-1);
  render();
  if (!saved || !mine) return; // not saved: the words are still waiting and are tried again next time
  if (added.length) {
    if (result.reason) showNotice(WHY_PHONE_SORTED[result.reason]);
    else sayWhereTheyWent(added);
  } else {
    addToDraft(dump.text);
    openTyping('No task found in that. Your words are still here to change or keep.', true);
  }
}

// Words saved just before the app was closed.
export function finishWaiting() {
  const live = getText(LIVE_KEY);
  if (live && !listening && commit(s => s.pendingDumps.push({ id: newId('dump'), text: live, created_at: Date.now() }))) setText(LIVE_KEY, '');
  [...state.pendingDumps].forEach(sortDump);
  sortNotes();
  setTimeout(sortNotes, PART_SETTLES_MS + 1000); // picks up a recording cut off moments ago
}

// --- Typing box ---
function addToDraft(words) {
  setText(DRAFT_KEY, [getText(DRAFT_KEY), words].filter(Boolean).join('\n'));
}
export function openTyping(message, offerOneTask = false) {
  $('text-dump-drawer').classList.remove('hidden');
  $('text-dump-input').value = getText(DRAFT_KEY);
  $('keep-as-one-btn').classList.toggle('hidden', !offerOneTask);
  $('text-dump-input').focus();
  if (message) showNotice(message);
}
function closeTyping() {
  $('text-dump-drawer').classList.add('hidden');
}

function setUpTyping() {
  const input = $('text-dump-input');
  $('open-text-drawer-btn').addEventListener('click', () => ($('text-dump-drawer').classList.contains('hidden') ? openTyping() : closeTyping()));
  $('close-text-drawer-btn').addEventListener('click', closeTyping);
  input.addEventListener('input', () => {
    setText(DRAFT_KEY, input.value);
    $('keep-as-one-btn').classList.add('hidden');
  });
  $('text-dump-form').addEventListener('submit', e => {
    e.preventDefault();
    const words = input.value.trim();
    if (!words || !takeIn(words)) return; // not saved: the words stay in the box
    input.value = '';
    setText(DRAFT_KEY, '');
    closeTyping();
  });
  $('keep-as-one-btn').addEventListener('click', () => {
    const words = input.value.trim().replace(/\s+/g, ' ');
    if (!words) return;
    let added = [];
    if (!commit(s => { added = addTasks(s, [{ title: words.slice(0, 300), duration_mins: 15 }]); })) return;
    input.value = '';
    setText(DRAFT_KEY, '');
    closeTyping();
    render();
    sayWhereTheyWent(added);
  });
}

// --- Voice notes ---
let why = 'network';   // why the waiting notes are waiting
let sortingNotes = false;
let askedAgain = false;

const WHY_WAITING = {
  network: 'It will be sorted when you are back online.',
  limit: 'Today’s free limit is used up, so it will be sorted later.',
  auth: 'Your voice key is not working. Open Settings to fix it.',
  model: 'Google has changed its AI, so the app needs an update to sort it.',
  busy: 'The AI is busy. It will be sorted soon.',
  bad: 'Sorting did not work that time.',
  full: 'Your phone is out of space. Free some up and it will be sorted.',
  nokey: 'Voice is turned off. Set it up in Settings to sort it.'
};

// Part of a recording that this window, or another one, is still making. If the app was closed
// mid-sentence, the part that was saved counts as finished a few seconds later.
const PART_SETTLES_MS = 15000;
const isBeingRecorded = note => (rec.active && note.id === rec.id) || (note.partAt && Date.now() - note.partAt < PART_SETTLES_MS);

async function notesOnStrip() {
  const notes = (await allNotes()).filter(n => !isBeingRecorded(n));
  const waiting = notes.filter(n => !isStuck(n));
  return waiting.length ? { notes: waiting, stuck: false } : { notes: notes.filter(isStuck), stuck: true };
}

export async function refreshNotesStrip() {
  const { notes, stuck } = await notesOnStrip();
  $('voice-pending-strip').classList.toggle('hidden', !notes.length || sortingNotes);
  if (!notes.length) return;
  $('voice-pending-text').textContent = stuck
    ? (notes[0].empty ? 'No task heard in a voice note. Try it again, or delete it.' : 'A voice note could not be read. Try it again, or delete it and say it once more.')
    : `Voice note saved. ${WHY_WAITING[why]}`;
}

export async function sortNotes({ evenStuck = false } = {}) {
  if (sortingNotes) { askedAgain = true; return; }
  const waiting = (await allNotes()).filter(n => !isBeingRecorded(n) && (evenStuck || !isStuck(n)));
  if (!waiting.length || !hasAnyKey() || navigator.onLine === false) {
    if (waiting.length) why = hasAnyKey() ? 'network' : 'nokey';
    refreshNotesStrip();
    return;
  }
  if (sortingNotes) { askedAgain = true; return; }
  sortingNotes = true;
  $('voice-pending-strip').classList.add('hidden');
  setSorting(1);
  try {
    do {
      askedAgain = false;
      for (const note of await allNotes()) {
        if (isBeingRecorded(note) || (isStuck(note) && !evenStuck)) continue;
        const reason = await sortOneNote(note);
        if (reason) why = reason;
        // No service to reach: the rest would only fail the same way. Anything else is about this note.
        if (['network', 'limit', 'busy', 'full'].includes(reason)) break;
      }
      evenStuck = false;
    } while (askedAgain);
  } finally {
    sortingNotes = false;
    setSorting(-1);
    refreshNotesStrip();
  }
}

// Resolves to a reason if the note is still waiting.
async function sortOneNote(note) {
  if (state.sortedNotes.includes(note.id)) { await deleteNote(note.id); return null; }
  let result;
  try {
    let audio = note.blob;
    if (!/wav/.test(audio.type)) audio = (await toSpeechWav(audio)) || audio;
    result = await sortVoice(audio);
  } catch (e) {
    result = { reason: 'bad' }; // this recording cannot be opened
  }
  if (result.reason) {
    if (result.reason === 'bad') await keep({ ...note, tries: (note.tries || 0) + 1 });
    return result.reason;
  }
  if (!result.tasks.length) {
    if (result.words) {
      // It was heard, there was just no task in it. Hand the words over.
      addToDraft(result.words);
      await deleteNote(note.id);
      openTyping('No task found in that voice note. Here is what it said.', true);
    } else {
      await keep({ ...note, empty: true });
    }
    return null;
  }
  let added = [];
  const saved = commit(s => {
    if (s.sortedNotes.includes(note.id)) return;
    s.sortedNotes.push(note.id);
    added = addTasks(s, result.tasks);
  });
  if (!saved) return 'full'; // the recording stays and is tried again
  await deleteNote(note.id);
  render();
  sayWhereTheyWent(added);
  return null;
}
async function keep(note) { try { await saveNote(note); } catch (e) {} }

// --- Recording ---
const MAX_RECORD_SECONDS = 300;
const SAVE_EVERY_CHUNKS = 5; // seconds of talking that could be lost if the phone dies mid-sentence
let rec = { active: false };
let startingMic = false;

function setListeningScreen(on, title) {
  $('mic-btn').classList.toggle('voice-cta-idle', !on);
  $('mic-btn').classList.toggle('voice-cta-listening', on);
  $('mic-cta-text').textContent = on ? 'Listening' : 'Voice dump';
  $('live-transcript-box').classList.toggle('hidden', !on);
  if (on) $('live-box-title').textContent = title;
}

const rawBlob = r => new Blob(r.chunks, { type: r.recorder.mimeType || r.chunks[0]?.type || 'audio/webm' });

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    openTyping('This browser cannot record. Type here, or use the mic on your keyboard.');
    return;
  }
  if (startingMic) return; // a second tap while the microphone is still waking up
  startingMic = true;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (err) {
    openTyping('The microphone is blocked. Allow it for this app, or type here instead.');
    return;
  } finally {
    startingMic = false;
  }
  getAudioCtx(); // wake audio inside the tap, so conversion works later
  const recorder = new MediaRecorder(stream);
  const r = rec = { active: true, id: Date.now(), stream, recorder, chunks: [], keep: true, timer: null, saved: Promise.resolve(false) };
  recorder.ondataavailable = e => {
    if (!e.data?.size) return;
    r.chunks.push(e.data);
    if (r.chunks.length % SAVE_EVERY_CHUNKS === 0) saveProgress(r);
  };
  recorder.onstop = () => finishRecording(r);
  recorder.start(1000);
  setListeningScreen(true, 'Recording');
  const show = () => {
    const secs = Math.floor((Date.now() - r.id) / 1000);
    $('live-transcript-text').textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}  Just talk. It gets sorted into tasks for you.`;
    if (secs >= MAX_RECORD_SECONDS) stopRecording(true);
  };
  show();
  r.timer = setInterval(show, 500);
}

// One save at a time, in order, so an early part can never replace the finished note.
function saveProgress(r, isPart = true) {
  const blob = rawBlob(r);
  r.saved = r.saved.then(() => saveNote({ id: r.id, blob, type: blob.type, partAt: isPart ? Date.now() : 0 })).then(() => true, () => false);
  return r.saved;
}

function stopRecording(keepIt) {
  if (!rec.active) return;
  rec.active = false;
  rec.keep = keepIt;
  clearInterval(rec.timer);
  setListeningScreen(false);
  try { rec.recorder.stop(); } catch (e) { finishRecording(rec); }
}

async function finishRecording(r) {
  // Android can end a recording by itself, for example when a call comes in.
  if (r.active) { r.active = false; clearInterval(r.timer); setListeningScreen(false); }
  r.stream.getTracks().forEach(t => t.stop());
  if (!r.keep || !r.chunks.length) {
    await r.saved;
    try { await deleteNote(r.id); } catch (e) {}
    return;
  }
  if (Date.now() - r.id < 800) { showNotice('That was very short. Talk a little longer next time.'); return; }
  if (await saveProgress(r, false)) { sortNotes(); return; }
  // The phone would not store the recording, so sorting it now is the only chance.
  setSorting(1);
  const result = await sortVoice((await toSpeechWav(rawBlob(r))) || rawBlob(r)).catch(() => ({ reason: 'bad' }));
  setSorting(-1);
  if (result.tasks?.length) {
    let added = [];
    commit(s => { added = addTasks(s, result.tasks); });
    render();
    sayWhereTheyWent(added);
  } else {
    showNotice('That voice note could not be saved or sorted. Your phone may be low on space. Please say it again or type it.');
  }
}

// --- Listening without a key: the phone turns speech into words ---
let speech = null, listening = false, heardBefore = '', heardNow = '';
const allHeard = () => [heardBefore, heardNow].filter(Boolean).join(' ').trim();

function makeSpeech() {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) return null;
  const s = new Speech();
  s.continuous = true;
  s.interimResults = true;
  s.lang = navigator.language || 'en-AU';
  s.onresult = event => {
    if (!listening) return; // the browser can report once more after Done or Cancel
    heardNow = [...event.results].map(r => r[0].transcript.trim()).join(' ').trim();
    setText(LIVE_KEY, allHeard());
    $('live-transcript-text').textContent = allHeard() || 'Listening…';
  };
  s.onerror = event => {
    if (event.error === 'no-speech' || event.error === 'aborted') return;
    const words = allHeard();
    stopListening(false);
    if (words) addToDraft(words);
    openTyping(words ? 'Listening stopped. Here is what was heard so far.' : 'Listening is not working right now. Type here, or use the mic on your keyboard.');
  };
  s.onend = () => {
    heardBefore = allHeard();
    heardNow = '';
    // Phones stop listening at every pause; carry on until the person taps Done.
    if (listening) setTimeout(() => { if (listening) try { s.start(); } catch (e) {} }, 150);
  };
  return s;
}

function startListening() {
  speech = speech || makeSpeech();
  if (!speech) { openTyping(); return; }
  listening = true;
  heardBefore = heardNow = '';
  setListeningScreen(true, 'Listening');
  $('live-transcript-text').textContent = 'Start talking…';
  try { speech.start(); } catch (e) {}
}

function stopListening(keepIt) {
  if (!listening) return;
  listening = false;
  setListeningScreen(false);
  const words = allHeard();
  heardBefore = heardNow = '';
  try { if (keepIt) speech.stop(); else speech.abort(); } catch (e) {}
  if (!keepIt || !words || takeIn(words)) setText(LIVE_KEY, '');
}

// --- The red button ---
export function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
export function phoneCanListen() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition) && !isIos();
}
export const isCapturing = () => listening || rec.active;
// True while closing or reloading the app would interrupt something.
export const isBusy = () => isCapturing() || sorting > 0 || !$('text-dump-drawer').classList.contains('hidden');

export function startVoice() {
  if (hasAnyKey()) startRecording();
  else if (!setupWasSkipped()) openVoiceSetup('gemini');
  else if (phoneCanListen()) startListening();
  else openTyping('Type here, or use the mic on your keyboard. Set up voice any time in Settings.');
}
function stopVoice(keepIt) {
  if (rec.active) stopRecording(keepIt);
  else stopListening(keepIt);
}

export function setUpCapture() {
  setUpTyping();
  $('mic-btn').addEventListener('click', () => (isCapturing() ? stopVoice(true) : startVoice()));
  $('stop-mic-early-btn').addEventListener('click', () => stopVoice(true));
  $('cancel-mic-btn').addEventListener('click', () => stopVoice(false));
  $('voice-pending-retry-btn').addEventListener('click', () => sortNotes({ evenStuck: true }));
  $('voice-pending-discard-btn').addEventListener('click', async () => {
    const { notes } = await notesOnStrip();
    const what = notes.length === 1 ? 'this voice note' : `these ${notes.length} voice notes`;
    if (!window.confirm(`Delete ${what}? ${notes.length === 1 ? 'It has' : 'They have'} not been turned into tasks.`)) return;
    for (const note of notes) try { await deleteNote(note.id); } catch (e) {}
    refreshNotesStrip();
  });
  // Going to the background can be the last thing the app gets to do.
  document.addEventListener('visibilitychange', () => { if (document.hidden && rec.active && rec.chunks.length) saveProgress(rec); });
}
