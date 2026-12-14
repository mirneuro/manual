// Shared helpers for the API routes (files starting with "_" are not routes on Vercel).
//
// Environment variables:
//   DATABASE_URL    Neon Postgres connection string (added by the Vercel ↔ Neon integration)
//   ADMIN_PASSWORD  master admin password: creates the first admin account. As the x-admin-password header
//                   it only works when ALLOW_ADMIN_PASSWORD_HEADER=true (off by default)
//   QUIZ_API_KEY    optional key for the external AI system (sent as the x-api-key header);
//                   it can read materials and submit quizzes as drafts, but never publish or delete
//   SESSION_SECRET  optional key for signing login sessions (falls back to a key derived from DATABASE_URL)

import pg from 'pg';
import crypto from 'node:crypto';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1, idleTimeoutMillis: 10_000 });
// Neon closes idle connections (e.g. when the database suspends). Without this listener that
// would crash the function; with it the broken connection is dropped and a new one is opened.
pool.on('error', (err) => console.warn('Postgres idle connection error:', err.message));

export const MATERIAL_KINDS = ['presentation', 'meeting_notes', 'other'];
export const MATERIAL_STATUSES = ['new', 'in_progress', 'used'];
export const QUIZ_STATUSES = ['draft', 'published'];
export const MAX_CONTENT_CHARS = 1_000_000;

let schemaReady = null;
export function ensureSchema() {
  if (!schemaReady) {
    schemaReady = pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id               BIGSERIAL PRIMARY KEY,
        username         TEXT        NOT NULL UNIQUE,
        full_name        TEXT        NOT NULL,
        role             TEXT        NOT NULL DEFAULT 'staff',
        password_hash    TEXT        NOT NULL,
        must_change_pw   BOOLEAN     NOT NULL DEFAULT true,
        active           BOOLEAN     NOT NULL DEFAULT true,
        session_version  INTEGER     NOT NULL DEFAULT 1,
        failed_logins    INTEGER     NOT NULL DEFAULT 0,
        locked_until     TIMESTAMPTZ,
        last_login_at    TIMESTAMPTZ,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS quiz_results (
        id          BIGSERIAL PRIMARY KEY,
        name        TEXT        NOT NULL,
        quiz        TEXT        NOT NULL,
        correct     INTEGER     NOT NULL,
        total       INTEGER     NOT NULL,
        score       INTEGER     NOT NULL,
        passed      BOOLEAN     NOT NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      ALTER TABLE quiz_results ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE quiz_results ADD COLUMN IF NOT EXISTS left_count INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE quiz_results ADD COLUMN IF NOT EXISTS ended_early BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE quiz_results ADD COLUMN IF NOT EXISTS end_reason TEXT;
      CREATE TABLE IF NOT EXISTS training_materials (
        id          BIGSERIAL PRIMARY KEY,
        title       TEXT        NOT NULL,
        kind        TEXT        NOT NULL DEFAULT 'other',
        department  TEXT        NOT NULL DEFAULT '',
        file_name   TEXT        NOT NULL DEFAULT '',
        content     TEXT        NOT NULL,
        status      TEXT        NOT NULL DEFAULT 'new',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS quizzes (
        id           BIGSERIAL PRIMARY KEY,
        title        TEXT        NOT NULL,
        department   TEXT        NOT NULL DEFAULT '',
        description  TEXT        NOT NULL DEFAULT '',
        material_id  BIGINT      REFERENCES training_materials(id) ON DELETE SET NULL,
        questions    JSONB       NOT NULL DEFAULT '[]'::jsonb,
        status       TEXT        NOT NULL DEFAULT 'draft',
        source       TEXT        NOT NULL DEFAULT 'admin',
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS ai_jobs (
        id           BIGSERIAL PRIMARY KEY,
        material_id  BIGINT      NOT NULL REFERENCES training_materials(id) ON DELETE CASCADE,
        count        INTEGER     NOT NULL DEFAULT 10,
        status       TEXT        NOT NULL DEFAULT 'queued',
        attempts     INTEGER     NOT NULL DEFAULT 0,
        quiz_id      BIGINT      REFERENCES quizzes(id) ON DELETE SET NULL,
        error        TEXT        NOT NULL DEFAULT '',
        requested_by BIGINT      REFERENCES users(id) ON DELETE SET NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        started_at   TIMESTAMPTZ,
        finished_at  TIMESTAMPTZ,
        updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS ai_jobs_status_idx ON ai_jobs (status, id);
      -- how many questions each attempt draws at random from the quiz's bank (0 = all of them)
      ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS per_attempt INTEGER NOT NULL DEFAULT 0;`).catch((err) => { schemaReady = null; throw err; });
  }
  return schemaReady;
}

function safeEqual(given, expected) {
  if (!expected || typeof given !== 'string' || !given) return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

// ── Passwords ────────────────────────────────────────────────────────────────
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, SCRYPT);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  const [kind, saltB64, hashB64] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(String(password), Buffer.from(saltB64, 'base64'), expected.length, SCRYPT);
  return crypto.timingSafeEqual(actual, expected);
}

/** Returns an error message, or null if the password is acceptable. */
export function passwordProblem(password) {
  const p = String(password ?? '');
  if (p.length < 8) return 'Password must be at least 8 characters.';
  if (p.length > 200) return 'Password is too long.';
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return 'Password must contain at least one letter and one number.';
  return null;
}

// ── Sessions (signed cookie; middleware.js verifies the same signature) ───────
export const SESSION_COOKIE = 'mn_session';
export const SESSION_HOURS = 12;

function sessionKey() {
  const secret = process.env.SESSION_SECRET || process.env.DATABASE_URL || '';
  return crypto.createHash('sha256').update('mn-session:' + secret).digest();
}

function b64url(buf) { return Buffer.from(buf).toString('base64url'); }

export function signSession(user) {
  const payload = b64url(JSON.stringify({
    uid: String(user.id), role: user.role, ver: user.session_version,
    exp: Math.floor(Date.now() / 1000) + SESSION_HOURS * 3600,
  }));
  const sig = b64url(crypto.createHmac('sha256', sessionKey()).update(payload).digest());
  return `${payload}.${sig}`;
}

function readSessionToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', sessionKey()).update(payload).digest();
  let given;
  try { given = Buffer.from(sig, 'base64url'); } catch { return null; }
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  let data;
  try { data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (!data || typeof data.exp !== 'number' || data.exp < Date.now() / 1000) return null;
  return data;
}

export function getCookie(req, name) {
  const header = req.headers?.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function isLocalRequest(req) {
  const host = String(req.headers?.host || '');
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}

export function sessionCookie(req, token) {
  const secure = isLocalRequest(req) ? '' : '; Secure';
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_HOURS * 3600}${secure}`;
}

export function clearSessionCookie(req) {
  const secure = isLocalRequest(req) ? '' : '; Secure';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export const PUBLIC_USER_COLUMNS = 'id, username, full_name, role, must_change_pw, active, last_login_at, created_at';

/** The logged-in user (checked against the database), or null. */
export async function getSessionUser(req) {
  const data = readSessionToken(getCookie(req, SESSION_COOKIE));
  if (!data) return null;
  const { rows } = await pool.query(
    `SELECT ${PUBLIC_USER_COLUMNS}, session_version FROM users WHERE id = $1`, [data.uid]
  );
  const user = rows[0];
  if (!user || !user.active || user.session_version !== data.ver) return null;
  return user;
}

/**
 * Who is calling: { role: 'admin' | 'staff' | 'api' | null, user }.
 * A logged-in user whose password change is still pending only gets role 'pending'.
 */
export async function getAuth(req) {
  // The master password as a header is a shared key with no per-person record and no attempt limit, so it is
  // off unless ALLOW_ADMIN_PASSWORD_HEADER=true (e.g. for a one-off script). Admins sign in with their account.
  if (process.env.ALLOW_ADMIN_PASSWORD_HEADER === 'true' &&
      safeEqual(req.headers['x-admin-password'], process.env.ADMIN_PASSWORD)) return { role: 'admin', user: null };
  if (safeEqual(req.headers['x-api-key'], process.env.QUIZ_API_KEY)) return { role: 'api', user: null };
  const user = await getSessionUser(req);
  if (!user) return { role: null, user: null };
  if (user.must_change_pw) return { role: 'pending', user };
  return { role: user.role === 'admin' ? 'admin' : 'staff', user };
}

/** Kept for the material/quiz routes: 'admin', 'api', 'staff', 'pending' or null. */
export async function getRole(req) {
  return (await getAuth(req)).role;
}

export function cleanText(v, max) {
  return String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').trim().slice(0, max);
}

export function cleanLine(v, max) {
  return String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

export function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return null; } }
  return null;
}

export function parseId(v) {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/**
 * Validates a list of questions. Each question: { q, opts: [2-6 strings], ans: index, exp?: string }.
 * Returns { questions } or { error }.
 */
export function validateQuestions(list) {
  if (!Array.isArray(list)) return { error: 'questions must be an array.' };
  if (list.length > 200) return { error: 'A quiz can have at most 200 questions.' };
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i] || {};
    const q = cleanText(item.q ?? item.question, 1000);
    const rawOpts = Array.isArray(item.opts) ? item.opts : Array.isArray(item.options) ? item.options : null;
    if (!q) return { error: `Question ${i + 1}: question text is missing.` };
    if (!rawOpts) return { error: `Question ${i + 1}: answer options are missing.` };
    const opts = rawOpts.map((o) => cleanLine(o, 500)).filter(Boolean);
    if (opts.length < 2 || opts.length > 6) return { error: `Question ${i + 1}: needs 2 to 6 answer options.` };
    const ans = Number(item.ans ?? item.answer);
    if (!Number.isInteger(ans) || ans < 0 || ans >= opts.length) {
      return { error: `Question ${i + 1}: the correct answer must be an option number from 0 to ${opts.length - 1}.` };
    }
    const exp = cleanText(item.exp ?? item.explanation, 1000);
    out.push(exp ? { q, opts, ans, exp } : { q, opts, ans });
  }
  return { questions: out };
}

export async function withErrors(req, res, fn) {
  res.setHeader('Cache-Control', 'no-store');
  if (!process.env.DATABASE_URL) {
    return res.status(500).json({ error: 'Database is not configured (DATABASE_URL missing).' });
  }
  try {
    await ensureSchema();
    return await fn();
  } catch (err) {
    console.error(req.method, req.url, err);
    return res.status(500).json({ error: 'Server error.' });
  }
}
