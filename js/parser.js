// Splits a brain-dump into tasks on the phone, with no internet and no AI.
import { parseWhen } from './dates.js';

// A new task starts only where a clause opens with an action or intent ("call", "need to"...).
// So "Speak with Liam and Noah" stays one task, but "email Sarah and mark essays" splits in two.
const ACTION_VERBS = 'call|ring|phone|text|message|msg|email|e-mail|reply|respond|pay|book|order|buy|get|grab|pick|drop|send|post|mark|grade|prep|prepare|plan|print|photocopy|submit|fill|sign|approve|speak|talk|chat|meet|see|check|finish|start|write|draft|update|review|read|return|collect|organise|organize|sort|fix|renew|cancel|schedule|reschedule|follow|chase|ask|tell|remind|contact|clean|tidy|upload|download|find|look|confirm|arrange|set|make|do|go|visit|record|enter|log|issue|report|put|take|bring|move|change|add|clear|hand|give|let|research|watch|apply|register|enrol|enroll|pack|wash|cook|feed|walk';
const INTENT_PREFIX = String.raw`(?:(?:at some point|today|tomorrow|later|also|then|and|so|plus|oh|ok|okay|um|uh)\s*,?\s+)*(?:(?:i|we)(?:'ll| will)?\s+)?(?:(?:really\s+)?(?:need|have|got|want)\s+to\b|should\b|must\b|gotta\b|gonna\b|remind me(?:\s+\S+){0,4}?\s+to\b|don'?t forget(?: to\b)?|make sure (?:i |to |that i )?|remember to\b)\s*`;
const INTENT_RE = new RegExp('^' + INTENT_PREFIX, 'i');
const CONNECTOR_RE = /^(?:(?:and then|and also|and|then|also|plus|so|oh|ok|okay|um|uh)\s*,?\s+)+/i;
const ACTION_START_RE = new RegExp('^(?:' + INTENT_PREFIX + '|(?:' + ACTION_VERBS + ')\\b)', 'i');

const URGENT_RE = /\b(urgent|urgently|asap|immediately|right now|right away|critical|emergency|overdue)\b/i;
const LOW_RE = /\b(some point|someday|whenever|eventually|no rush|at some stage)\b/i;
const QUICK_RE = /\b(quick|quickly|five minute|5 minute|5-min|5 min|text|call|ring|reply|pay|approve|order|book|email|e-mail|message|sign|confirm|form)\b/i;

export function splitIntoTasks(text, now = Date.now()) {
  // "3.30pm" is a time, not the end of a sentence.
  let body = text.trim().replace(/(\d)\.(\d{2})(?=\s*(?:am|pm|a\.m|p\.m)\b)/gi, '$1:$2').replace(/\b([ap])\.m\.?/gi, '$1m');
  // Dump-level headers apply to every task: "Quick five minute jobs: ..." / "Urgent: ..."
  const allQuick = /^quick\s+(?:five|5)[\s-]+minute\s+jobs?\s*[:,-]?\s*/i.test(body);
  body = body.replace(/^quick\s+(?:five|5)[\s-]+minute\s+jobs?\s*[:,-]?\s*/i, '');
  const allUrgent = /^(?:urgent|asap)\s*[:,-]\s*/i.test(body);
  body = body.replace(/^(?:urgent|asap)\s*[:,-]\s*/i, '');

  const clauses = [];
  body.split(/[.!?;\n]+/).forEach(sentence => {
    const parts = sentence.split(/(\s*,\s*|\s+(?:and then|and also|and|then|also|plus)\s+)/i);
    let current = parts[0] || '';
    for (let i = 1; i < parts.length; i += 2) {
      const sep = parts[i];
      const seg = parts[i + 1] || '';
      const segCore = seg.replace(CONNECTOR_RE, '');
      // Capitalised mid-sentence word = probably a name ("Sarah and Mark"), not the verb "mark".
      const looksLikeName = /^[A-Z]/.test(segCore) && !/^I\b/.test(segCore);
      if (ACTION_START_RE.test(segCore) && !looksLikeName && current.trim()) {
        clauses.push(current);
        current = segCore;
      } else {
        current += sep + seg;
      }
    }
    clauses.push(current);
  });

  return clauses
    .map(c => c.trim().replace(CONNECTOR_RE, '').replace(/(?:[,\s]+(?:and then|and also|and|then|also|plus|so))+[,\s]*$/i, '').trim())
    // Short is fine ("Gym", "Bins"); only filler is left out.
    .filter(c => /[a-z]{2}/i.test(c) && !/^(?:um+|uh+|ok|okay|so|and|then|also|plus|yes|yep|no|hi|hey|oh|well|right)$/i.test(c))
    .map(clause => {
      let title = clause.replace(INTENT_RE, '').replace(/[,\s]+$/, '').trim() || clause;
      title = title.charAt(0).toUpperCase() + title.slice(1);

      const due = parseWhen(clause, now);
      const urgent = allUrgent || URGENT_RE.test(clause);
      const low = !urgent && !due && LOW_RE.test(clause);
      const quick = allQuick || QUICK_RE.test(clause);

      let scores = [5, 5, 5];
      let context = quick ? 'Quick job' : '';
      if (urgent) { scores = [8, 9, 8]; context = 'Urgent'; }
      else if (due) { scores = [6, 6, 6]; context = ''; }
      else if (low) { scores = [2, 2, 3]; context = 'Whenever'; }

      return {
        title,
        context,
        category: low ? 'Admin' : (quick ? 'Quick Errands' : 'General Focus'),
        duration_mins: quick ? 4 : 15,
        emotional_score: scores[0],
        urgency_score: scores[1],
        life_score: scores[2],
        due_datetime: due,
        needs_urgent_nudge: urgent
      };
    });
}
