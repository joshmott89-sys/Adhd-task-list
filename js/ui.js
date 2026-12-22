// Shared screen pieces: finding elements, short messages, Undo, and full-screen sheets.
export const $ = id => document.getElementById(id);

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Any part of the app can ask for the screen to be redrawn.
let drawer = () => {};
export function onRender(fn) { drawer = fn; }
export function render() { drawer(); }

// --- Short messages ---
let noticeTimer = null;
export function showNotice(message) {
  const box = $('notice-toast');
  box.textContent = message;
  box.classList.remove('hidden');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => box.classList.add('hidden'), 6000);
}

// --- Undo ---
// Each action hands over the one step that reverses it. Undo never restores an old copy of the whole
// list, so tasks that arrived in the meantime stay put.
let undoStep = null;
let undoTimer = null;
function hideUndo() {
  undoStep = null;
  clearTimeout(undoTimer);
  $('undo-toast').classList.replace('flex', 'hidden');
}
export function offerUndo(message, step) {
  undoStep = step;
  $('undo-toast-msg').textContent = message;
  $('undo-toast').classList.remove('hidden');
  $('undo-toast').classList.add('flex');
  clearTimeout(undoTimer);
  undoTimer = setTimeout(hideUndo, 6000);
}
export function runUndo() {
  const step = undoStep;
  hideUndo();
  if (step) { step(); render(); }
}

// --- Modals ---
export function showModal(id) {
  $(id).classList.remove('hidden');
  $(id).classList.add('flex');
  $(id).querySelector('h2')?.focus();
}
export function hideModal(id) {
  $(id).classList.add('hidden');
  $(id).classList.remove('flex');
}

// --- Full-screen sheets ---
// Android's Back gesture closes the top sheet instead of leaving the app.
const open = []; // { id, onBack, returnTo }
export const sheetIsOpen = () => open.length > 0;

export function openSheet(id, onBack) {
  open.push({ id, onBack, returnTo: document.activeElement });
  history.pushState({ sheet: open.length }, '');
  $(id).classList.remove('hidden');
  $(id).scrollTop = 0;
  $(id).querySelector('h2')?.focus();
}
let closing = false; // a second tap must not go back twice
export function closeSheet() {
  if (!open.length || closing) return;
  closing = true;
  history.back();
}

window.addEventListener('popstate', () => {
  closing = false;
  const sheet = open.pop();
  if (!sheet) return;
  $(sheet.id).classList.add('hidden');
  if (sheet.onBack) sheet.onBack();
  if (sheet.returnTo && sheet.returnTo.isConnected) sheet.returnTo.focus({ preventScroll: true });
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
