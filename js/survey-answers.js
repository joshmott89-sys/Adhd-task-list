// What the survey remembers, when it may ask, and the message it writes. No screens here.
// Kept under its own name, apart from the task list and out of backup files.
import { DAY_MS } from './store.js';

export const SURVEY_KEY = 'focusfive_survey';
export const MOST_INVITES = 2;
const ASK_AGAIN_DAYS = 3;

const fresh = id => ({ id, firstSeen: null, invites: 0, nextInvite: 0, answers: {}, sentAt: null });

export function readSurvey(id) {
  try {
    const saved = JSON.parse(localStorage.getItem(SURVEY_KEY) || 'null');
    if (saved && saved.id === id && saved.answers && typeof saved.answers === 'object') return { ...fresh(id), ...saved };
  } catch (e) {}
  return fresh(id);
}
// Returns false if the phone would not save it.
export function changeSurvey(id, change) {
  const next = readSurvey(id);
  change(next);
  try { localStorage.setItem(SURVEY_KEY, JSON.stringify(next)); return true; } catch (e) { return false; }
}

const startOfDay = t => new Date(t).setHours(0, 0, 0, 0);

// The popup waits until the day after this version arrives, asks twice at most, three days apart,
// and never on a day that already has a backup question.
export function mayInvite(survey, { now = Date.now(), hasTasks, backupToday }) {
  if (survey.sentAt || survey.invites >= MOST_INVITES) return false;
  if (!hasTasks || backupToday) return false;
  if (!survey.firstSeen || startOfDay(survey.firstSeen) >= startOfDay(now)) return false;
  return now >= survey.nextInvite;
}
export function noteInvite(survey, now = Date.now()) {
  survey.invites += 1;
  survey.nextInvite = startOfDay(now) + ASK_AGAIN_DAYS * DAY_MS;
}
export function neverInvite(survey) { survey.invites = MOST_INVITES; }

// Answers are kept as lists of words, so a saved answer still reads right if the choices change.
export const answerTo = (survey, question) => {
  const words = [].concat(survey.answers[question.id] || []).map(w => String(w).trim()).filter(Boolean);
  return question.kind === 'words' ? words : words.filter(w => question.options.includes(w));
};
export const answered = (survey, questions) => questions.filter(q => answerTo(survey, q).length);

export function writeMessage(survey, questions) {
  return ['My FocusFive answers', ...answered(survey, questions).map(q => `${q.ask}\n${answerTo(survey, q).join('\n')}`)].join('\n\n');
}
