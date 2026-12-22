// Keeps a complete copy of the app on the phone so it opens with no signal.
//
// The saved copy is always used first, then compared with the website in the background. If anything
// changed, the whole set is replaced together, so old and new files are never mixed. The next opening
// uses it. There is no version number to remember: publishing changed files is enough.
const CACHE = 'focusfive-app';
const FILES = [
  './', 'styles.css', 'manifest.json',
  'js/app.js', 'js/ai.js', 'js/backup.js', 'js/capture.js', 'js/dates.js', 'js/install-button.js',
  'js/install-settings.js', 'js/list.js', 'js/parser.js', 'js/quick.js', 'js/ranking.js', 'js/setup.js',
  'js/sound.js', 'js/store.js', 'js/survey.js', 'js/survey-answers.js', 'js/survey-questions.js', 'js/tasks.js', 'js/timers.js', 'js/ui.js', 'js/updates.js',
  'js/voice-notes.js', 'js/wins.js',
  'fonts/oswald-latin-600-normal.woff2', 'fonts/oswald-latin-700-normal.woff2',
  'fonts/atkinson-hyperlegible-latin-400-normal.woff2', 'fonts/atkinson-hyperlegible-latin-700-normal.woff2',
  'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'
];
const urlOf = file => new URL(file, self.registration.scope).href;

// Fetches every file. Fails as a whole if any one of them is missing.
async function fetchAll(cache) {
  return Promise.all(FILES.map(async file => {
    const response = await fetch(urlOf(file), { cache });
    if (!response.ok || response.redirected) throw new Error(`${file}: ${response.status}`);
    return { url: urlOf(file), response };
  }));
}

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil((async () => {
    const files = await fetchAll('reload');
    const cache = await caches.open(CACHE);
    await Promise.all(files.map(f => cache.put(f.url, f.response)));
  })());
});

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  // Every way of opening the app (?action=voice and so on) is the same page.
  const isPage = request.mode === 'navigate' && (url.href.split(/[?#]/)[0] === self.registration.scope || url.pathname.endsWith('/index.html'));
  const key = isPage ? self.registration.scope : url.href.split(/[?#]/)[0];
  event.respondWith((async () => (await (await caches.open(CACHE)).match(key)) || fetch(request))());
});

async function checkForNewVersion() {
  const cache = await caches.open(CACHE);
  const files = await fetchAll('no-cache');
  let changed = false;
  for (const f of files) {
    const [saved, fresh] = await Promise.all([cache.match(f.url), f.response.clone().arrayBuffer()]);
    const old = saved ? new Uint8Array(await saved.arrayBuffer()) : null;
    const now = new Uint8Array(fresh);
    if (!old || old.length !== now.length || old.some((b, i) => b !== now[i])) { changed = true; break; }
  }
  if (!changed) return;
  await Promise.all(files.map(f => cache.put(f.url, f.response)));
  for (const client of await self.clients.matchAll()) client.postMessage('new-version-saved');
}
// One check at a time. Being asked during a check means one more afterwards, since the app may
// have been published in between.
let checking = null, askedAgain = false;
async function keepChecking() {
  do {
    askedAgain = false;
    try { await checkForNewVersion(); } catch (e) {} // offline, or half-published: keep the saved copy
  } while (askedAgain);
  checking = null;
}
self.addEventListener('message', event => {
  if (event.data !== 'check-for-new-version') return;
  if (checking) askedAgain = true; else checking = keepChecking();
  event.waitUntil(checking);
});
