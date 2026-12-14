// Quizzes built from training materials.
//
//   GET    /api/quizzes            published quizzes, WITHOUT questions (any signed-in user — the Quiz Center;
//                                  the questions are given out one attempt at a time by api/exam.js)
//          with admin password / AI key: all quizzes, ?status=draft|published to filter
//   GET    /api/quizzes?id=5       one quiz                       admin or AI key
//   POST   /api/quizzes            create a quiz                  admin, or AI key (always saved as draft)
//   PUT    /api/quizzes?id=5       update / publish / unpublish   admin
//   DELETE /api/quizzes?id=5       delete                         admin
//
// per_attempt: how many questions each attempt draws at random from the bank (0 = all, in random order).
// Question format: { "q": "text", "opts": ["A", "B", "C", "D"], "ans": 0, "exp": "optional explanation" }
// ("question", "options", "answer", "explanation" are accepted as aliases.)

import {
  pool, getAuth, audit, parseBody, parseId, cleanText, cleanLine, validateQuestions, withErrors, QUIZ_STATUSES,
} from './_lib.js';

const COLUMNS = `id, title, department, description, material_id, questions, status, source, per_attempt,
  jsonb_array_length(questions) AS question_count, created_at, updated_at`;

// Questions drawn at random for each attempt: 0 = all. Returns null when the value is not allowed.
function perAttempt(v) {
  if (v === undefined || v === null || v === '') return 0;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 1000 ? n : null;
}

function fkError(err) { return err && err.code === '23503'; }

export default function handler(req, res) {
  return withErrors(req, res, async () => {
    const { role, user } = await getAuth(req);
    if (!role || role === 'pending') return res.status(401).json({ error: 'Please sign in.' });
    const id = req.query?.id !== undefined ? parseId(req.query.id) : undefined;
    if (id === null) return res.status(400).json({ error: 'Invalid id.' });

    if (req.method === 'GET') {
      if (role === 'staff' || req.query?.view === 'center') { // the Quiz Center: published quizzes only
        const { rows } = await pool.query(
          `SELECT id, title, department, description, per_attempt, jsonb_array_length(questions) AS question_count FROM quizzes
            WHERE status = 'published' AND jsonb_array_length(questions) > 0
            ORDER BY created_at ASC, id ASC`
        );
        return res.status(200).json({ quizzes: rows });
      }
      if (id) {
        const { rows } = await pool.query(`SELECT ${COLUMNS} FROM quizzes WHERE id = $1`, [id]);
        if (!rows.length) return res.status(404).json({ error: 'Quiz not found.' });
        return res.status(200).json({ quiz: rows[0] });
      }
      const status = req.query?.status;
      if (status && !QUIZ_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status filter.' });
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM quizzes ${status ? 'WHERE status = $1' : ''} ORDER BY updated_at DESC, id DESC`,
        status ? [status] : []
      );
      return res.status(200).json({ quizzes: rows });
    }

    if (role === 'staff') return res.status(403).json({ error: 'Admins only.' });

    if (req.method === 'POST') {
      const body = parseBody(req);
      if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });
      const title = cleanLine(body.title, 200);
      if (!title) return res.status(400).json({ error: 'Title is required.' });
      const v = validateQuestions(body.questions ?? []);
      if (v.error) return res.status(400).json({ error: v.error });
      let status = role === 'admin' && QUIZ_STATUSES.includes(body.status) ? body.status : 'draft';
      if (status === 'published' && !v.questions.length) {
        return res.status(400).json({ error: 'A quiz needs at least one question before it can be published.' });
      }
      const materialId = body.material_id == null || body.material_id === '' ? null : parseId(body.material_id);
      if (materialId === null && body.material_id != null && body.material_id !== '') {
        return res.status(400).json({ error: 'Invalid material_id.' });
      }
      const per = perAttempt(body.per_attempt);
      if (per === null) return res.status(400).json({ error: 'Questions per attempt must be a whole number (0 = all).' });
      try {
        const { rows } = await pool.query(
          `INSERT INTO quizzes (title, department, description, material_id, questions, status, source, per_attempt)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8) RETURNING ${COLUMNS}`,
          [title, cleanLine(body.department, 100), cleanText(body.description, 2000), materialId,
            JSON.stringify(v.questions), status, role === 'api' ? 'ai' : 'admin', per]
        );
        return res.status(201).json({ quiz: rows[0] });
      } catch (err) {
        if (fkError(err)) return res.status(400).json({ error: 'material_id does not match any material.' });
        throw err;
      }
    }

    if (role !== 'admin') return res.status(403).json({ error: 'Only an admin can change or delete quizzes.' });

    if (req.method === 'PUT') {
      if (!id) return res.status(400).json({ error: 'id is required.' });
      const body = parseBody(req);
      if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });
      const sets = [];
      const vals = [];
      const add = (expr, val) => { vals.push(val); sets.push(expr.replace('?', `$${vals.length}`)); };

      if (body.title !== undefined) {
        const t = cleanLine(body.title, 200);
        if (!t) return res.status(400).json({ error: 'Title cannot be empty.' });
        add('title = ?', t);
      }
      if (body.department !== undefined) add('department = ?', cleanLine(body.department, 100));
      if (body.description !== undefined) add('description = ?', cleanText(body.description, 2000));
      if (body.material_id !== undefined) {
        const m = body.material_id === null || body.material_id === '' ? null : parseId(body.material_id);
        if (m === null && body.material_id !== null && body.material_id !== '') return res.status(400).json({ error: 'Invalid material_id.' });
        add('material_id = ?', m);
      }
      if (body.per_attempt !== undefined) {
        const per = perAttempt(body.per_attempt);
        if (per === null) return res.status(400).json({ error: 'Questions per attempt must be a whole number (0 = all).' });
        add('per_attempt = ?', per);
      }
      let newQuestions = null;
      if (body.questions !== undefined) {
        const v = validateQuestions(body.questions);
        if (v.error) return res.status(400).json({ error: v.error });
        newQuestions = v.questions;
        add('questions = ?::jsonb', JSON.stringify(v.questions));
      }
      if (body.status !== undefined) {
        if (!QUIZ_STATUSES.includes(body.status)) return res.status(400).json({ error: 'Invalid status.' });
        if (body.status === 'published') {
          let count = newQuestions ? newQuestions.length : null;
          if (count === null) {
            const r = await pool.query('SELECT jsonb_array_length(questions) AS n FROM quizzes WHERE id = $1', [id]);
            if (!r.rows.length) return res.status(404).json({ error: 'Quiz not found.' });
            count = r.rows[0].n;
          }
          if (!count) return res.status(400).json({ error: 'A quiz needs at least one question before it can be published.' });
        }
        add('status = ?', body.status);
      }
      if (newQuestions && !newQuestions.length && body.status === undefined) {
        sets.push(`status = 'draft'`); // an emptied quiz cannot stay published
      }
      if (!sets.length) return res.status(400).json({ error: 'Nothing to update.' });
      vals.push(id);
      try {
        const { rows } = await pool.query(
          `UPDATE quizzes SET ${sets.join(', ')}, updated_at = now() WHERE id = $${vals.length} RETURNING ${COLUMNS}`,
          vals
        );
        if (!rows.length) return res.status(404).json({ error: 'Quiz not found.' });
        if (body.status !== undefined) await audit(user, 'quiz.' + (body.status === 'published' ? 'publish' : 'unpublish'), rows[0].title);
        return res.status(200).json({ quiz: rows[0] });
      } catch (err) {
        if (fkError(err)) return res.status(400).json({ error: 'material_id does not match any material.' });
        throw err;
      }
    }

    if (req.method === 'DELETE') {
      if (!id) return res.status(400).json({ error: 'id is required.' });
      const { rows: del } = await pool.query('DELETE FROM quizzes WHERE id = $1 RETURNING title', [id]);
      if (!del.length) return res.status(404).json({ error: 'Quiz not found.' });
      await audit(user, 'quiz.delete', del[0].title);
      return res.status(200).json({ ok: true });
    }

    res.setHeader('Allow', 'GET, POST, PUT, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  });
}
