// Test server. Serves this folder, or (after GET /__use/<git-ref>) an older version of the app from
// git history at the same address, so tests can update the app the way a real phone would see it.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let ref = '';
let next = false; // pretend a newer version has been published

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/__up') return res.end('up');
  if (url.pathname.startsWith('/__use/')) { next = false; ref = url.pathname.slice(7).replace(/[^\w.-]/g, ''); return res.end(ref || 'working copy'); }
  if (url.pathname === '/__next') { next = true; return res.end('ok'); }
  let file = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
  const full = path.resolve(root, file);
  if (!full.startsWith(root + path.sep) || file.startsWith('.')) { res.writeHead(403); return res.end(); }
  try {
    let body = ref ? execFileSync('git', ['show', `${ref}:${file}`], { cwd: root, maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] }) : await fs.readFile(full);
    if (next && file === 'styles.css') body = Buffer.concat([body, Buffer.from('\n:root{--next-version:1}')]);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(4173);
