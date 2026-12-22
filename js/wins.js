// What got done this week.
import { state } from './store.js';
import { weekStart } from './ranking.js';
import { $, el, showModal, hideModal } from './ui.js';

const winsThisWeek = () => state.completedWins.filter(w => w.completed_at >= weekStart());

export function renderWinsButton() {
  const count = winsThisWeek().length;
  $('wins-count-pill').textContent = count;
  // The bar fills at around ten a week.
  $('header-arc-bar').style.width = `${count ? Math.min(100, Math.max(12, count * 10)) : 0}%`;
}

function openWins() {
  const wins = winsThisWeek();
  $('wins-total-number').textContent = wins.length;
  $('wins-encouragement').textContent = wins.length >= 5
    ? 'That is a big week. You picked what mattered and got it done.'
    : wins.length
      ? 'Every one of these is off your mind. No guilt for anything still on the list.'
      : 'A fresh week. Tick off your first one whenever you are ready.';

  const kinds = new Map();
  wins.forEach(w => { const k = w.category || 'General Focus'; kinds.set(k, (kinds.get(k) || 0) + 1); });
  $('wins-themes-list').replaceChildren(...[...kinds].map(([kind, n]) => el('span', 'px-2.5 py-1 rounded-lg bg-[#FFFDF9] dark:bg-slate-800 border-2 border-charcoalInk dark:border-parchment font-display text-xs font-bold uppercase tracking-wider text-charcoalInk dark:text-parchment', `${kind} (${n})`)));
  $('wins-recent-list').replaceChildren(...wins.slice(0, 8).map(w => el('li', 'text-sm font-bold text-charcoalInk dark:text-parchment bg-[#FFFDF9] dark:bg-slate-800 border-2 border-charcoalInk/70 dark:border-parchment/60 rounded-xl px-3 py-2 break-words', w.title)));
  for (const id of ['wins-themes-list', 'wins-recent-list']) $(id).parentElement.classList.toggle('hidden', !wins.length);
  showModal('wins-modal');
}

export function setUpWins() {
  const close = () => hideModal('wins-modal');
  $('open-wins-btn').addEventListener('click', openWins);
  $('close-wins-modal-btn').addEventListener('click', close);
  $('celebrate-more-btn').addEventListener('click', close);
  $('wins-modal').addEventListener('click', e => { if (e.target.id === 'wins-modal') close(); });
}
