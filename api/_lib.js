// Shared helpers for the API routes (files starting with "_" are not routes on Vercel).
//
// Environment variables:
//   DATABASE_URL    Neon Postgres connection string (added by the Vercel ↔ Neon integration)
//   ADMIN_PASSWORD  master admin password: creates the first admin account. As the x-admin-password header
//                   it only works when ALLOW_ADMIN_PASSWORD_HEADER=true (off by default)
//   QUIZ_API_KEY    optional key for the external AI system (sent as the x-api-key header);
//                   it can read materials and submit quizzes as drafts, but never publish or delete
//   MANUAL_API_KEY  optional key for other programs that read the manual's text (api/manual.js, read only)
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
      -- quiz attempts run on the server (api/exam.js); up to 2 tries per person per quiz (try_no 1, 2)
      CREATE TABLE IF NOT EXISTS exam_attempts (
        id          BIGSERIAL PRIMARY KEY,
        user_id     BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        quiz_key    TEXT        NOT NULL,
        quiz_title  TEXT        NOT NULL,
        questions   JSONB       NOT NULL,
        answers     JSONB       NOT NULL DEFAULT '[]'::jsonb,
        correct     INTEGER     NOT NULL DEFAULT 0,
        left_count  INTEGER     NOT NULL DEFAULT 0,
        reason      TEXT,
        status      TEXT        NOT NULL DEFAULT 'open',
        started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        finished_at TIMESTAMPTZ
      );
      ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS try_no INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE exam_attempts DROP CONSTRAINT IF EXISTS exam_attempts_user_id_quiz_key_key; -- the old one-try rule
      CREATE UNIQUE INDEX IF NOT EXISTS exam_attempts_try_idx ON exam_attempts (user_id, quiz_key, try_no);
      ALTER TABLE quiz_results ADD COLUMN IF NOT EXISTS attempt_id BIGINT REFERENCES exam_attempts(id) ON DELETE SET NULL;
      -- failed sign-ins, for rate limiting by network address (instead of locking people's accounts)
      CREATE TABLE IF NOT EXISTS login_failures (
        id        BIGSERIAL PRIMARY KEY,
        ip        TEXT        NOT NULL,
        username  TEXT        NOT NULL,
        at        TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS login_failures_ip_idx ON login_failures (ip, at);
      -- what admins did (who, when, what)
      CREATE TABLE IF NOT EXISTS audit_log (
        id         BIGSERIAL PRIMARY KEY,
        at         TIMESTAMPTZ NOT NULL DEFAULT now(),
        actor_id   BIGINT,
        actor_name TEXT        NOT NULL DEFAULT '',
        action     TEXT        NOT NULL,
        details    TEXT        NOT NULL DEFAULT ''
      );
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
      ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS per_attempt INTEGER NOT NULL DEFAULT 0;
      -- content updates (api/content.js): an admin's new information for one card of the manual, merged in by the
      -- AI and published only after an admin approves it
      CREATE TABLE IF NOT EXISTS content_updates (
        id           BIGSERIAL PRIMARY KEY,
        panel        TEXT        NOT NULL,
        card_index   INTEGER     NOT NULL,
        department   TEXT        NOT NULL DEFAULT '',
        card_title   TEXT        NOT NULL DEFAULT '',
        old_html     TEXT        NOT NULL,
        old_hash     TEXT        NOT NULL,
        info         TEXT        NOT NULL,
        file_name    TEXT        NOT NULL DEFAULT '',
        new_html     TEXT,
        changes      TEXT        NOT NULL DEFAULT '',
        status       TEXT        NOT NULL DEFAULT 'pending', -- pending (AI at work), ready, no_change, applied, rejected, failed
        error        TEXT        NOT NULL DEFAULT '',
        commit_sha   TEXT        NOT NULL DEFAULT '',
        requested_by BIGINT      REFERENCES users(id) ON DELETE SET NULL,
        decided_by   BIGINT      REFERENCES users(id) ON DELETE SET NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        decided_at   TIMESTAMPTZ
      );
      -- the AI job queue (api/ai-quiz.js) runs content updates too
      ALTER TABLE ai_jobs ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'quiz';
      ALTER TABLE ai_jobs ADD COLUMN IF NOT EXISTS update_id BIGINT REFERENCES content_updates(id) ON DELETE CASCADE;
      ALTER TABLE ai_jobs ALTER COLUMN material_id DROP NOT NULL;
      -- no card chosen: the AI first picks the card(s) (job kind 'route'); card_index stays empty until then.
      -- scan = the department's cards as text for that step; group_id links the extra cards of one request;
      -- note = why the AI chose the card, or why nothing needs to change (status 'no_change')
      ALTER TABLE content_updates ALTER COLUMN card_index DROP NOT NULL;
      ALTER TABLE content_updates ADD COLUMN IF NOT EXISTS scan TEXT NOT NULL DEFAULT '';
      ALTER TABLE content_updates ADD COLUMN IF NOT EXISTS note TEXT NOT NULL DEFAULT '';
      ALTER TABLE content_updates ADD COLUMN IF NOT EXISTS group_id BIGINT;
      -- a NEW card (job kind 'newcard'): old_html stays empty; card_index = the card it goes after (empty = at the
      -- end of the department) and old_hash that card's hash; example_html = a card of the department to copy the style of
      ALTER TABLE content_updates ADD COLUMN IF NOT EXISTS new_card BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE content_updates ADD COLUMN IF NOT EXISTS example_html TEXT NOT NULL DEFAULT '';
      -- title_fixed: the admin typed the new card's / department's name (the AI must keep it).
      -- A NEW department (job kind 'newdept'): new_dept, panel stays '' until it is published; dept_meta = JSON
      -- { name, icon, heading, summary, tags, overview, section } for its sidebar button, overview tile and header
      ALTER TABLE content_updates ADD COLUMN IF NOT EXISTS title_fixed BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE content_updates ADD COLUMN IF NOT EXISTS new_dept BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE content_updates ADD COLUMN IF NOT EXISTS dept_meta TEXT NOT NULL DEFAULT '';
      -- the "Ask the Manual" chatbot (api/chat.js): one row per question; the AI answers it as job kind 'chat'.
      -- sources = the manual pieces sent with it (JSON); kept 30 days
      CREATE TABLE IF NOT EXISTS chat_questions (
        id          BIGSERIAL PRIMARY KEY,
        user_id     BIGINT      REFERENCES users(id) ON DELETE CASCADE,
        question    TEXT        NOT NULL,
        history     TEXT        NOT NULL DEFAULT '',
        sources     TEXT        NOT NULL DEFAULT '[]',
        answer      TEXT        NOT NULL DEFAULT '',
        status      TEXT        NOT NULL DEFAULT 'pending', -- pending, answered, failed, cancelled
        error       TEXT        NOT NULL DEFAULT '',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        answered_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS chat_questions_user_idx ON chat_questions (user_id, created_at);
      ALTER TABLE ai_jobs ADD COLUMN IF NOT EXISTS chat_id BIGINT REFERENCES chat_questions(id) ON DELETE CASCADE;`).catch((err) => { schemaReady = null; throw err; });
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

// Passwords people pick most often (with letters and a number); refused even when long enough.
const COMMON_PASSWORDS = new Set(['password1', 'password12', 'password123', 'password1234', 'passw0rd', 'passw0rd1',
  'qwerty123', 'qwerty1234', 'abc12345', 'abcd1234', 'abc123456', '1q2w3e4r', '1q2w3e4r5t', 'iloveyou1', 'welcome1',
  'welcome123', 'letmein1', 'admin123', 'admin1234', 'administrator1', 'changeme1', 'changeme123', 'monkey123',
  'dragon123', 'football1', 'baseball1', 'sunshine1', 'princess1', 'trustno1', 'master123', 'hello123', 'test1234',
  'test12345', 'summer2024', 'summer2025', 'summer2026', 'winter2025', 'winter2026', 'spring2026', 'mirneuro1',
  'mirneurology1', 'neurology1', 'neurology123', 'doctor123', 'medical123', 'clinic123', 'hospital1']);

/** Returns an error message, or null if the password is acceptable. */
export function passwordProblem(password, username) {
  const p = String(password ?? '');
  if (p.length < 10) return 'Password must be at least 10 characters.';
  if (p.length > 200) return 'Password is too long.';
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return 'Password must contain at least one letter and one number.';
  const low = p.toLowerCase();
  if (COMMON_PASSWORDS.has(low) || /^(.)\1+$/.test(p) || /^(0123456789|1234567890|abcdefghij)/.test(low)) return 'This password is too common. Please choose another.';
  if (username && String(username).length >= 3 && low.includes(String(username).toLowerCase())) return 'The password must not contain your username.';
  return null;
}

// Possible patient information (PHI). The manual's database is not meant to hold any (same checks as the page).
const PHI_CHECKS = [
  ['date of birth', /\b(DOB|D\.O\.B\.?|date of birth|birth ?date)\b/i],
  ['medical record / account number', /\b(MRN|medical record (no|number|#)|chart (no|number|#)|acct ?#|account (no|number|#))\b/i],
  ['Social Security number', /\b\d{3}-\d{2}-\d{4}\b/],
  ['patient name label', /\b(patient name|pt\.? name|patient:|pt:)/i],
];
/** Labels of the kinds of patient information the text seems to contain (empty if none). */
export function findPhi(text) {
  return PHI_CHECKS.filter(([, re]) => re.test(String(text || ''))).map(([label]) => label);
}

/** The caller's network address (Vercel sets x-forwarded-for; the first entry is the client). */
export function clientIp(req) {
  const xff = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return cleanLine(xff || req.headers?.['x-real-ip'] || req.socket?.remoteAddress || 'unknown', 64);
}

/** Records what an admin did. Never fails the request. */
export async function audit(user, action, details) {
  try {
    await pool.query('INSERT INTO audit_log (actor_id, actor_name, action, details) VALUES ($1, $2, $3, $4)',
      [user?.id ?? null, user ? `${user.full_name} (${user.username})` : 'AI worker key / master password', action, cleanLine(details, 500)]);
  } catch (err) { console.warn('audit log failed:', err.message); }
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
