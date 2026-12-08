// Shared helpers for the Quiz Builder API routes (files starting with "_" are not routes on Vercel).
//
// Environment variables:
//   DATABASE_URL    Neon Postgres connection string (added by the Vercel ↔ Neon integration)
//   ADMIN_PASSWORD  admin password — full access (sent as the x-admin-password header)
//   QUIZ_API_KEY    optional key for the external AI system (sent as the x-api-key header);
//                   it can read materials and submit quizzes as drafts, but never publish or delete

import pg from 'pg';
import crypto from 'node:crypto';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });

export const MATERIAL_KINDS = ['presentation', 'meeting_notes', 'other'];
export const MATERIAL_STATUSES = ['new', 'in_progress', 'used'];
export const QUIZ_STATUSES = ['draft', 'published'];
export const MAX_CONTENT_CHARS = 1_000_000;

let schemaReady = null;
export function ensureSchema() {
  if (!schemaReady) {
    schemaReady = pool.query(`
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
      );`).catch((err) => { schemaReady = null; throw err; });
  }
  return schemaReady;
}

function safeEqual(given, expected) {
  if (!expected || typeof given !== 'string' || !given) return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/** Returns 'admin', 'api' or null. */
export function getRole(req) {
  if (safeEqual(req.headers['x-admin-password'], process.env.ADMIN_PASSWORD)) return 'admin';
  if (safeEqual(req.headers['x-api-key'], process.env.QUIZ_API_KEY)) return 'api';
  return null;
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
