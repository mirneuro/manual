// Quiz results API — stores staff quiz attempts in Postgres (Neon via Vercel).
//
//   POST   /api/quiz-results              add a result by hand                   (admin)
//          (quiz results are saved by api/exam.js, which runs and grades the quiz on the server)
//   GET    /api/quiz-results              list all attempts, each with kind 'standard' or 'ai'   (admin)
//   GET    /api/quiz-results?mine=true    the signed-in user's own attempts (any signed-in user)
//   DELETE /api/quiz-results?id=5         delete one attempt               (admin)
//   DELETE /api/quiz-results?all=true     delete all attempts              (admin)
//
// Admin = a signed-in admin account (or the x-admin-password header when ALLOW_ADMIN_PASSWORD_HEADER=true).
// Staff can only read their own results; they can't add, change or delete any (no made-up scores).
// Deleting a result also deletes its quiz attempt, so the person gets that try back (2 tries per quiz).

import { pool, getAuth, parseBody, cleanLine, withErrors, audit } from './_lib.js';
import { BANKS } from './_banks.js';

const PASS_PERCENT = 80; // every quiz in the manual requires 80% to pass

// kind: 'standard' for the manual's built-in quizzes (api/_banks.js), 'ai' for Quiz Builder / AI quizzes (dbq<ID>).
// Older results without a server attempt are sorted by their quiz title.
const STANDARD_TITLES = Object.values(BANKS).map((b) => b.title);
const COLUMNS =`r.id, r.name, r.quiz, r.correct, r.total, r.score, r.passed, r.created_at, r.user_id, r.left_count, r.ended_early, r.end_reason, u.username,
  CASE WHEN a.quiz_key IS NOT NULL THEN (CASE WHEN a.quiz_key LIKE 'dbq%' THEN 'ai' ELSE 'standard' END)
       WHEN r.quiz = ANY($1::text[]) THEN 'standard' ELSE 'ai' END AS kind`;
const FROM = `quiz_results r LEFT JOIN users u ON u.id = r.user_id LEFT JOIN exam_attempts a ON a.id = r.attempt_id`;

export default function handler(req, res) {
  return withErrors(req, res, async () => {
    const { role, user } = await getAuth(req);
    if (!role || role === 'pending') return res.status(401).json({ error: 'Please sign in.' });
    if (role === 'api') return res.status(403).json({ error: 'Not allowed with the API key.' });
    const q = req.query || {};

    if (req.method === 'POST') {
      if (role !== 'admin') return res.status(403).json({ error: 'Quiz results are saved automatically when you finish a quiz.' });
      const body = parseBody(req);
      if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });
      // Signed-in users are always recorded under their own account name.
      const name = user ? user.full_name : (cleanLine(body.name, 120) || 'Unknown');
      const quiz = cleanLine(body.quiz, 200);
      const correct = Number(body.correct);
      const total = Number(body.total);
      if (!quiz || !Number.isInteger(correct) || !Number.isInteger(total) ||
          total < 1 || total > 1000 || correct < 0 || correct > total) {
        return res.status(400).json({ error: 'Invalid quiz result.' });
      }
      // How many times the person left the quiz screen (exam mode), and whether the quiz was ended for it.
      const leftCount = Number.isInteger(Number(body.left_count)) ? Math.min(Math.max(Number(body.left_count), 0), 1000) : 0;
      // Why the person was warned, or why the attempt was ended (e.g. left the quiz screen).
      const endReason = cleanLine(body.end_reason, 200) || null;
      const endedEarly = body.ended_early === true;
      const score = Math.round((correct / total) * 100);
      const passed = score >= PASS_PERCENT; // decided here, never taken from the browser
      const { rows } = await pool.query(
        `INSERT INTO quiz_results (name, quiz, correct, total, score, passed, user_id, left_count, ended_early, end_reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, created_at`,
        [name, quiz, correct, total, score, passed, user ? user.id : null, leftCount, endedEarly, endReason]
      );
      return res.status(201).json({ ok: true, id: rows[0].id, created_at: rows[0].created_at });
    }

    if (req.method === 'GET') {
      if (q.mine === 'true') {
        if (!user) return res.status(400).json({ error: 'Sign in with an account to see your own results.' });
        const { rows } = await pool.query(
          `SELECT ${COLUMNS} FROM ${FROM}
            WHERE r.user_id = $2 ORDER BY r.created_at DESC, r.id DESC`, [STANDARD_TITLES, user.id]
        );
        return res.status(200).json({ results: rows });
      }
      if (role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM ${FROM}
          ORDER BY r.created_at ASC, r.id ASC`, [STANDARD_TITLES]
      );
      return res.status(200).json({ results: rows });
    }

    if (req.method === 'DELETE') {
      if (role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
      if (q.id !== undefined) {
        const id = Number(q.id);
        if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid id.' });
        const { rows: gone } = await pool.query('DELETE FROM quiz_results WHERE id = $1 RETURNING name, quiz, score, user_id, attempt_id', [id]);
        const rowCount = gone.length;
        if (!rowCount) return res.status(404).json({ error: 'Result not found (it may already be deleted).' });
        const r = gone[0];
        // the person can take the quiz again: remove their attempt (by link, or for older results by quiz title)
        if (r.attempt_id) await pool.query('DELETE FROM exam_attempts WHERE id = $1', [r.attempt_id]);
        else if (r.user_id) await pool.query('DELETE FROM exam_attempts WHERE user_id = $1 AND quiz_title = $2', [r.user_id, r.quiz]);
        await audit(user, 'result.delete', `${r.name} — ${r.quiz} (${r.score}%)`);
        return res.status(200).json({ ok: true, deleted: rowCount });
      }
      // Deleting everything must be asked for explicitly, so a request with a missing id can't wipe the table.
      if (q.all !== 'true') return res.status(400).json({ error: 'Pass ?id=<result id> to delete one result, or ?all=true to delete all.' });
      const { rowCount } = await pool.query('DELETE FROM quiz_results');
      await pool.query('DELETE FROM exam_attempts');
      await audit(user, 'result.delete_all', `${rowCount} result(s)`);
      return res.status(200).json({ ok: true, deleted: rowCount });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  });
}
