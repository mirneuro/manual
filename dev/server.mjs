// Local development server: runs the manual like Vercel does, on your own computer.
//
//   npm run dev        then open http://localhost:3000
//
// - Pages are served from the repo root; middleware.js guards them exactly as on Vercel.
// - /api/<name> runs the handler in api/<name>.js.
// - The database is a local PGlite Postgres stored in .localdb/ (never the production Neon database).
// - Approved content updates are written to this folder's index.html (see git diff), not to GitHub.
// - ADMIN_PASSWORD and SESSION_SECRET come from .env.local; on first run the file is created with
//   random values. Open .env.local to see the master admin password for the first-time setup page.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 3000;
const DB_PORT = Number(process.env.DB_PORT) || 54329;
const ENV_FILE = path.join(ROOT, '.env.local');

// ── Environment ───────────────────────────────────────────────────────────────
if (!fs.existsSync(ENV_FILE)) {
  const rand = () => crypto.randomBytes(18).toString('base64url');
  fs.writeFileSync(ENV_FILE, [
    '# Local development only (ignored by git). Used by `npm run dev`.',
    `ADMIN_PASSWORD=${rand()}`,
    `SESSION_SECRET=${rand()}`,
    '# QUIZ_API_KEY=',
    '',
  ].join('\n'));
  console.log('Created .env.local with a new local master admin password.');
}
for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && m[1] !== 'DATABASE_URL') process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
}
// Always the local database, even if .env.local holds a production DATABASE_URL.
process.env.DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${DB_PORT}/postgres`;
// Content updates (api/content.js) change this computer's index.html, never the GitHub repository.
process.env.CONTENT_LOCAL_FILE ||= path.join(ROOT, 'index.html');

// ── Local Postgres (PGlite) ──────────────────────────────────────────────────
const db = await PGlite.create(path.join(ROOT, '.localdb'));
const dbServer = new PGLiteSocketServer({ db, port: DB_PORT, host: '127.0.0.1' });
await dbServer.start();

// ── API handlers and middleware (imported after the environment is set) ──────
const apiDir = path.join(ROOT, 'api');
const handlers = {};
for (const file of fs.readdirSync(apiDir)) {
  if (!file.endsWith('.js') || file.startsWith('_')) continue;
  handlers[file.slice(0, -3)] = (await import(pathToFileURL(path.join(apiDir, file)).href)).default;
}
const middleware = (await import(pathToFileURL(path.join(ROOT, 'middleware.js')).href)).default;
const MIDDLEWARE_SKIP = /^\/(api\/|login\.html$|favicon\.ico$)/;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.webm': 'video/webm', '.mp4': 'video/mp4',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Vercel-style helpers on the Node response.
function wrapResponse(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (obj) => {
    if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
    return res;
  };
  res.send = (body) => { res.end(typeof body === 'object' && !Buffer.isBuffer(body) ? JSON.stringify(body) : body); return res; };
  return res;
}

async function handleApi(req, res, url) {
  const name = url.pathname.slice('/api/'.length).replace(/\/$/, '');
  const handler = handlers[name];
  if (!handler) return res.status(404).json({ error: 'Not found.' });
  req.query = Object.fromEntries(url.searchParams);
  const raw = await readBody(req);
  if (raw.length) {
    const text = raw.toString('utf8');
    req.body = /json/i.test(req.headers['content-type'] || '') ? (() => { try { return JSON.parse(text); } catch { return text; } })() : text;
  }
  await handler(req, res);
}

async function runMiddleware(req, url) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  return middleware(new Request(url, { method: req.method, headers }));
}

function serveStatic(res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.resolve(ROOT, '.' + rel);
  const ext = path.extname(file).toLowerCase();
  const dir = path.dirname(file);
  const inside = file.startsWith(ROOT + path.sep) && (dir === ROOT || dir === path.join(ROOT, 'images')); // top level + images/
  if (!inside || !TYPES[ext] || path.basename(file).startsWith('.') || !fs.existsSync(file)) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end('Not found');
  }
  res.setHeader('Content-Type', TYPES[ext]);
  res.setHeader('Cache-Control', 'no-store');
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  wrapResponse(res);
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (!MIDDLEWARE_SKIP.test(url.pathname)) {
      const mw = await runMiddleware(req, url);
      if (!mw.headers.get('x-middleware-next')) {
        res.statusCode = mw.status;
        mw.headers.forEach((v, k) => res.setHeader(k, v));
        return res.end(await mw.text());
      }
    }
    serveStatic(res, url);
  } catch (err) {
    console.error(req.method, req.url, err);
    if (!res.headersSent) res.status(500).json({ error: 'Dev server error.' });
    else res.end();
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Mir Neurology manual running at http://localhost:${PORT}`);
  console.log(`Local database: .localdb/ (PGlite on 127.0.0.1:${DB_PORT})`);
});

async function shutdown() {
  server.close();
  await dbServer.stop().catch(() => {});
  await db.close().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
