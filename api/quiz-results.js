// Quiz results API — stores staff quiz attempts in Postgres (Neon via Vercel).
//
//   POST   /api/quiz-results              save one attempt for the signed-in user
//   GET    /api/quiz-results              list all attempts                (admin)
//   GET    /api/quiz-results?mine=true    the signed-in user's own attempts (any signed-in user)
//   DELETE /api/quiz-results?id=5         delete one attempt               (admin)
//   DELETE /api/quiz-results?all=true     delete all attempts              (admin)
//
// Admin = a signed-in admin account (or the x-admin-password header when ALLOW_ADMIN_PASSWORD_HEADER=true).
// Staff can only save and read their own results; they can never see others' results or delete anything.
// Each person gets MAX_ATTEMPTS attempt(s) per quiz; an admin can allow another by deleting the result.

import { pool, getAuth, parseBody, cleanLine, withErrors } from './_lib.js';

const PASS_PERCENT = 80; // every quiz in the manual requires 80% to pass
const MAX_ATTEMPTS = 1;  // attempts per person per quiz

const COLUMNS =`r.id, r.name, r.quiz, r.correct, r.total, r.score, r.passed, r.created_at, r.user_id, r.left_count, r.ended_early, r.end_reason, u.username`;

export default function handler(req, res) {
  return withErrors(req, res, async () => {
    const { role, user } = await getAuth(req);
    if (!role || role === 'pending') return res.status(401).json({ error: 'Please sign in.' });
    if (role === 'api') return res.status(403).json({ error: 'Not allowed with the API key.' });
    const q = req.query || {};

    if (req.method === 'POST') {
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
      if (user && role !== 'admin') {
        const { rows: used } = await pool.query(
          'SELECT COUNT(*)::int AS n FROM quiz_results WHERE user_id = $1 AND quiz = $2', [user.id, quiz]);
        if (used[0].n >= MAX_ATTEMPTS) {
          return res.status(409).json({ error: 'You have already taken this quiz. Please contact your supervisor.', attempts: used[0].n });
        }
      }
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
          `SELECT ${COLUMNS} FROM quiz_results r LEFT JOIN users u ON u.id = r.user_id
            WHERE r.user_id = $1 ORDER BY r.created_at DESC, r.id DESC`, [user.id]
        );
        return res.status(200).json({ results: rows });
      }
      if (role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM quiz_results r LEFT JOIN users u ON u.id = r.user_id
          ORDER BY r.created_at ASC, r.id ASC`
      );
      return res.status(200).json({ results: rows });
    }

    if (req.method === 'DELETE') {
      if (role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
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

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  });
}
