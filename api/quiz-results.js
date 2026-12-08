// Quiz results API — stores staff quiz attempts in Postgres (Neon via Vercel).
//
//   POST   /api/quiz-results   save one attempt (public: called when a quiz is finished)
//   GET    /api/quiz-results   list all attempts       (requires x-admin-password header)
//   DELETE /api/quiz-results?id=5     delete one attempt   (requires x-admin-password header)
//   DELETE /api/quiz-results?all=true delete all attempts  (requires x-admin-password header)
//
// Environment variables (set in Vercel → Project → Settings → Environment Variables):
//   DATABASE_URL    added automatically when the Neon database is connected to the project
//   ADMIN_PASSWORD  password for the Quiz Results admin dashboard

import pg from 'pg';
import crypto from 'node:crypto';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });

let tableReady = null;
function ensureTable() {
  if (!tableReady) {
    tableReady = pool.query(`
      CREATE TABLE IF NOT EXISTS quiz_results (
        id          BIGSERIAL PRIMARY KEY,
        name        TEXT        NOT NULL,
        quiz        TEXT        NOT NULL,
        correct     INTEGER     NOT NULL,
        total       INTEGER     NOT NULL,
        score       INTEGER     NOT NULL,
        passed      BOOLEAN     NOT NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )`).catch((err) => { tableReady = null; throw err; });
  }
  return tableReady;
}

function isAdmin(req) {
  const expected = process.env.ADMIN_PASSWORD;
  const given = req.headers['x-admin-password'];
  if (!expected || typeof given !== 'string') return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function cleanText(v, max) {
  return String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return null; } }
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (!process.env.DATABASE_URL) {
    return res.status(500).json({ error: 'Database is not configured (DATABASE_URL missing).' });
  }

  try {
    await ensureTable();

    if (req.method === 'POST') {
      const body = parseBody(req);
      if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });

      const name = cleanText(body.name, 120) || 'Unknown';
      const quiz = cleanText(body.quiz, 200);
      const correct = Number(body.correct);
      const total = Number(body.total);
      if (!quiz || !Number.isInteger(correct) || !Number.isInteger(total) ||
          total < 1 || total > 1000 || correct < 0 || correct > total) {
        return res.status(400).json({ error: 'Invalid quiz result.' });
      }
      const score = Math.round((correct / total) * 100);
      const passed = Boolean(body.passed);

      const { rows } = await pool.query(
        `INSERT INTO quiz_results (name, quiz, correct, total, score, passed)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, created_at`,
        [name, quiz, correct, total, score, passed]
      );
      return res.status(201).json({ ok: true, id: rows[0].id, created_at: rows[0].created_at });
    }

    if (req.method === 'GET' || req.method === 'DELETE') {
      if (!process.env.ADMIN_PASSWORD) {
        return res.status(500).json({ error: 'Admin password is not configured (ADMIN_PASSWORD missing).' });
      }
      if (!isAdmin(req)) return res.status(401).json({ error: 'Incorrect password.' });

      if (req.method === 'DELETE') {
        const q = req.query || {};
        if (q.id !== undefined) {
          const id = Number(q.id);
          if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid id.' });
          const { rowCount } = await pool.query('DELETE FROM quiz_results WHERE id = $1', [id]);
          if (!rowCount) return res.status(404).json({ error: 'Result not found (it may already be deleted).' });
          return res.status(200).json({ ok: true, deleted: rowCount });
        }
        // Deleting everything must be asked for explicitly, so a request with a missing id can't wipe the table.
        if (q.all !== 'true') return res.status(400).json({ error: 'Pass ?id=<result id> to delete one result, or ?all=true to delete all.' });
        const { rowCount } = await pool.query('DELETE FROM quiz_results');
        return res.status(200).json({ ok: true, deleted: rowCount });
      }

      const { rows } = await pool.query(
        `SELECT id, name, quiz, correct, total, score, passed, created_at
           FROM quiz_results ORDER BY created_at ASC, id ASC`
      );
      return res.status(200).json({ results: rows });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    console.error('quiz-results error:', err);
    return res.status(500).json({ error: 'Server error.' });
  }
}
