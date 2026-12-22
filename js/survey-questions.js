// The survey's words. Change them here only; the screens fit whatever is in the list.
//
// id       names this round of questions. A new id asks again from scratch.
// kind     'one' picks one answer, 'few' picks up to `upTo`, 'words' is a box to type or talk into.
// why      what the question rests on. Never shown in the app.
export const SURVEY = {
  id: '2026-12',
  questions: [
    {
      id: 'easy', kind: 'one', ask: 'FocusFive is easy to use.',
      options: ['Strongly agree', 'Agree', 'Not sure', 'Disagree', 'Strongly disagree'],
      why: 'Adapted from UMUX-LITE, a short usability check. A feature that gets skipped cannot help.'
    },
    {
      id: 'reason', kind: 'few', upTo: 2, ask: 'When a job on your list doesn’t get done, what’s the usual reason?',
      options: ['I forgot about it', 'I couldn’t get started', 'It felt too big', 'I ran out of time', 'It didn’t really need doing', 'I’d stopped opening the app'],
      why: 'Planning and starting are common sticking points (Fuermaier 2013, Langeheine 2026).'
    },
    {
      id: 'big-job', kind: 'one', ask: 'What would help most with a big job?',
      options: ['Seeing just the first step', 'Picking a time to start', 'Telling someone I’m doing it', 'Nothing extra, the list is enough'],
      why: 'Organising and planning skills (Matsumoto 2024, Stelz 2026), and being seen to make progress (Harkin 2016).'
    },
    {
      id: 'waiting', kind: 'one', ask: 'When a job has been waiting a while, how should the app show it?',
      options: ['Same as the others', 'A small quiet note', 'Bright, so I notice it', 'Ask me if I still want it'],
      why: 'How criticism and overdue lists land (Beaton 2022, Chen 2026).'
    },
    {
      id: 'reminder', kind: 'one', ask: 'How should you be reminded about a job with a set time?',
      options: ['Only when I open the app', 'In my phone’s calendar', 'An alert on my phone', 'No reminder, thanks'],
      why: 'Timed reminders helped, general nudges did not (Brandt 2020, Nordby 2022).'
    },
    {
      id: 'change', kind: 'one', ask: 'Since you started using FocusFive, getting things done is...',
      options: ['Much easier', 'A bit easier', 'About the same', 'A bit harder', 'Much harder'],
      why: 'A starting score, to compare with after any change.'
    },
    { id: 'wish', kind: 'words', ask: 'What’s one thing you wish it did?', why: 'Room for anything the choices missed.' }
  ]
};
