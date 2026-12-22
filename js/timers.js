// Countdowns kept as finish times, not as a count of ticks, so they stay right while the phone is
// locked and carry on if Android closes the app in the background.
const KEY = 'focusfive_timers';
export const LENGTH = { session: 60 * 60, sprint: 5 * 60 };
const FORGET_AFTER_MS = 3 * 60 * 60 * 1000;

const fresh = () => ({ open: false, wins: 0, session: { left: LENGTH.session, endsAt: null }, sprint: { left: LENGTH.sprint, endsAt: null } });
export let timers = fresh();

function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ ...timers, savedAt: Date.now() })); } catch (e) {}
}

export function restoreTimers(now = Date.now()) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && saved.session && saved.sprint && now - saved.savedAt < FORGET_AFTER_MS) {
      timers = { open: Boolean(saved.open), wins: Number(saved.wins) || 0, session: saved.session, sprint: saved.sprint };
      return;
    }
  } catch (e) {}
  timers = fresh();
}

export function secondsLeft(name, now = Date.now()) {
  const t = timers[name];
  return t.endsAt ? Math.max(0, Math.ceil((t.endsAt - now) / 1000)) : t.left;
}
export const isRunning = name => Boolean(timers[name].endsAt);

export function start(name, now = Date.now()) {
  const left = secondsLeft(name, now) || LENGTH[name];
  timers[name] = { left, endsAt: now + left * 1000 };
  save();
}
export function pause(name, now = Date.now()) {
  timers[name] = { left: secondsLeft(name, now), endsAt: null };
  save();
}
export function reset(name) {
  timers[name] = { left: LENGTH[name], endsAt: null };
  save();
}
export function setOpen(open) { timers.open = open; save(); }
export function addWins(n) { timers.wins = Math.max(0, timers.wins + n); save(); }

// Stops any timer that has run out. Returns [{ name, late }]: late means it ended while nobody was looking.
export function finished(now = Date.now()) {
  return ['session', 'sprint'].filter(name => timers[name].endsAt && timers[name].endsAt <= now).map(name => {
    const late = now - timers[name].endsAt > 3000;
    timers[name] = { left: 0, endsAt: null };
    save();
    return { name, late };
  });
}
