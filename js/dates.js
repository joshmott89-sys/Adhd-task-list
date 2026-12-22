// Reading and showing due dates.
// A due date with no time is stored as 23:59 on that day; older saves may hold midnight instead.

export function isDayOnly(date) {
  const h = date.getHours(), m = date.getMinutes();
  return (h === 23 && m === 59) || (h === 0 && m === 0);
}

export function dayStart(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function daysBetween(fromMs, toMs) {
  return Math.round((dayStart(toMs) - dayStart(fromMs)) / 86400000);
}

export function dueMs(task) {
  if (!task.due_datetime) return null;
  const d = new Date(task.due_datetime);
  if (isNaN(d)) return null;
  // A day-only date runs to the end of that day.
  if (isDayOnly(d)) d.setHours(23, 59, 0, 0);
  return d.getTime();
}

export function formatTime(date) {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatDay(ms, now = Date.now()) {
  const d = new Date(ms);
  const away = daysBetween(now, ms);
  if (away === 0) return 'today';
  if (away === 1) return 'tomorrow';
  if (away === -1) return 'yesterday';
  const weekday = d.toLocaleDateString('en-AU', { weekday: 'short' });
  if (Math.abs(away) < 7) return weekday;
  const date = d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${weekday} ${date}${year}`;
}

// "Due Thu 3:00 pm", "Due tomorrow", "Was due Mon 9:00 am"
export function formatDue(task, now = Date.now()) {
  const ms = dueMs(task);
  if (ms === null) return '';
  const d = new Date(task.due_datetime);
  const time = isDayOnly(d) ? '' : ` ${formatTime(d)}`;
  return `${ms < now ? 'Was due' : 'Due'} ${formatDay(ms, now)}${time}`;
}

const WEEKDAYS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
// "sat" and "sun" are left out as short forms: "sat with Jake" and "sun cream" are not dates.
const WEEKDAY_RE = /\b(?:(last|next|this)\s+)?(sunday|monday|mon|tuesday|tues?|wednesday|wed|thursday|thurs?|friday|fri|saturday)\b/;
const NOT_A_CLOCK = '(?=\\s*(?:$|[,)]|on\\b|this\\b|next\\b|today\\b|tomorrow\\b|tonight\\b|sharp\\b|sun|mon|tue|wed|thu|fri|sat))';

function readClock(text) {
  let m = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (m) {
    let h = Number(m[1]);
    const min = Number(m[2] || 0);
    if (h < 1 || h > 12 || min > 59) return null;
    if (m[3] === 'pm' && h < 12) h += 12;
    if (m[3] === 'am' && h === 12) h = 0;
    return { h, min };
  }
  if (/\b(?:at|by|before)\s+(?:noon|midday)\b/.test(text)) return { h: 12, min: 0 };
  m = text.match(new RegExp(`\\b(?:at|by)\\s+(\\d{1,2})(?::(\\d{2}))?${NOT_A_CLOCK}`)) || text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  if (h > 23 || min > 59 || (h === 0 && !m[2])) return null;
  const evening = /\b(?:tonight|evening|afternoon|arvo)\b/.test(text), morning = /\bmorning\b/.test(text);
  // "at 3" in a school day means the afternoon, and "7 tonight" is never 7 am.
  if (h >= 1 && h <= (evening ? 11 : 6) && !morning) h += 12;
  return { h, min };
}

function readDay(text, now) {
  const day = dayStart(now);
  const plus = n => { const d = new Date(day); d.setDate(d.getDate() + n); return d; };
  if (/\bday after tomorrow\b/.test(text)) return { date: plus(2) };
  if (/\btomorrow\b/.test(text)) return { date: plus(1) };
  if (/\b(?:today|tonight|this (?:morning|afternoon|arvo|evening))\b/.test(text)) return { date: plus(0) };
  let m = text.match(/\bin (\d{1,2}|a|one|two|three) (day|week)s?\b/);
  if (m) {
    const n = { a: 1, one: 1, two: 2, three: 3 }[m[1]] || Number(m[1]);
    return { date: plus(m[2] === 'week' ? n * 7 : n) };
  }
  m = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b(?:,?\\s+(20\\d{2})\\b)?`));
  let dayNo = m && Number(m[1]), monthName = m && m[2], year = m && m[3];
  if (!m) {
    m = text.match(new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,?\\s+(20\\d{2})\\b)?`));
    if (m) { dayNo = Number(m[2]); monthName = m[1]; year = m[3]; }
  }
  if (m && dayNo >= 1 && dayNo <= 31) {
    const month = MONTHS[monthName.slice(0, 3)];
    let date = new Date(year ? Number(year) : day.getFullYear(), month, dayNo);
    if (date.getMonth() !== month) return null;
    if (date < day && !year) date = new Date(day.getFullYear() + 1, month, dayNo);
    return { date };
  }
  m = text.match(WEEKDAY_RE);
  if (m && m[1] !== 'last') {
    const target = WEEKDAYS[m[2].slice(0, 3)];
    if (m[1] === 'next') {
      // "next Thursday" is the Thursday of next week, counting weeks from Monday.
      const monday = plus(-((day.getDay() + 6) % 7) + 7);
      monday.setDate(monday.getDate() + ((target + 6) % 7));
      return { date: monday };
    }
    return { date: plus((target - day.getDay() + 7) % 7), weekday: true };
  }
  return null;
}

// Finds the day and time in a few words, e.g. "Dentist Thursday 3pm". Returns an ISO string or null.
export function parseWhen(words, now = Date.now()) {
  const text = words.toLowerCase().replace(/\b(a|p)\.m\.?/g, '$1m').replace(/(\d)\.(\d{2})(?=\s*(?:am|pm)\b)/g, '$1:$2');
  const soon = text.match(/\bin (\d{1,3}|an?|half an) (minute|min|hour)s?\b/);
  if (soon) {
    const n = soon[1] === 'half an' ? 0.5 : (Number(soon[1]) || 1);
    return new Date(now + n * (soon[2] === 'hour' ? 3600000 : 60000)).toISOString();
  }
  const clock = readClock(text);
  const day = readDay(text, now);
  if (!clock && !day) return null;
  const due = day ? new Date(day.date) : dayStart(now);
  if (clock) due.setHours(clock.h, clock.min, 0, 0); else due.setHours(23, 59, 0, 0);
  if (due.getTime() < now) {
    if (!day) due.setDate(due.getDate() + 1);           // "3pm" said at 4pm means tomorrow
    else if (day.weekday) due.setDate(due.getDate() + 7); // "Thursday 9am" said on Thursday afternoon
  }
  return due.toISOString();
}

// AI answers sometimes give a bare date, which JavaScript would read as UTC.
export function cleanDue(value) {
  if (!value) return null;
  const bare = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).trim());
  const d = bare ? new Date(Number(bare[1]), Number(bare[2]) - 1, Number(bare[3]), 23, 59) : new Date(value);
  return isNaN(d) ? null : d.toISOString();
}
