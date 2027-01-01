# FocusFive

Say or type everything on your mind, then see only your top five. A phone app that runs from GitHub Pages at the address of this repository's `main` branch: merging to `main` puts it live.

Everything is stored on the phone. Nothing is sent anywhere except the words and recordings being sorted, and only when a free Google or Groq key has been added in Settings.

| Where | What |
|---|---|
| `index.html`, `js/`, `styles.css`, `fonts/` | The app. `js/app.js` lists what each file does. |
| `js/survey-questions.js` | The words of the short survey. A new `id` asks again. Answers stay on the phone unless the person sends them. |
| `sw.js` | Keeps a copy on the phone so it opens offline, and picks up new versions by itself. A new file in the app must be added to its list. |
| `src/styles.css`, `tailwind.config.js` | Source of `styles.css`. Run `npm run build:css` after changing styles or classes. |
| `.github/gemini-review/`, `.github/workflows/gemini-review.yml` | Gemini reads each pull request and comments with a verdict: safe to merge, look again or stop. It can read and comment only. Needs a `GEMINI_API_KEY` repository secret, from a Google project with no billing. |
| `tests/` | `npm test` checks the logic. `npm run test:browser` runs the app at Pixel size. Both run on every push. |

The saved list is under `focusfive_grandline_v1` in the browser's storage. Keep that name, or existing lists will not be found.
