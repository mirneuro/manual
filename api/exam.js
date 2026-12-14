// Quiz attempts, run and graded on the server. The browser never gets the answers up front: it receives the
// questions without them, sends each choice as it is made, and only then learns whether it was right.
// The result is saved here, so it can't be made up in the browser.
//
//   POST /api/exam?action=start   { quiz }                       → { attempt, title, questions:[{q,opts}] }
//   POST /api/exam?action=answer  { attempt, index, choice }     → { correct, ans, exp, answered, total }
//   POST /api/exam?action=leave   { attempt, reason, force? }    → { warned } or { ended, result }
//   POST /api/exam?action=finish  { attempt }                    → { result }
//
// quiz = a built-in quiz key (hipaa, sbar, fdq, maq, …) or dbq<ID> for a published Quiz Builder quiz of a
// department that has no built-in quiz. Built-in department quizzes also draw from the published Quiz Builder
// questions of their department (new questions first; see pickQuestions).
//
// Rules: one attempt per person per quiz (an admin can allow another by deleting the result). Leaving the quiz
// screen: the first time is a warning, the second time (or closing the page) ends the attempt. An attempt left
// open (page closed before the browser could report it) is ended the next time the person tries to start it.

import crypto from 'node:crypto';
import { pool, getAuth, parseBody, parseId, cleanLine, withErrors } from './_lib.js';
import { BANKS } from './_banks.js';

const PASS_PERCENT = 80;
const MAX_LEAVES = 2;

function shuffle(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function seeded(seed) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function hash(str) { return crypto.createHash('sha256').update(str).digest().readUInt32BE(0); }

/** Shuffles the options of each question and moves the answer index with them. */
function mixOptions(list) {
  return list.map((q) => {
    const order = shuffle(q.opts.map((_, i) => i));
    const o = { q: q.q, opts: order.map((i) => q.opts[i]), ans: order.indexOf(q.ans) };
    if (q.exp) o.exp = q.exp;
    return o;
  });
}

async function publishedQuestions(department) {
  const { rows } = await pool.query(
    `SELECT questions FROM quizzes WHERE status = 'published' AND department = $1 ORDER BY id`, [department]);
  return rows.flatMap((r) => (Array.isArray(r.questions) ? r.questions : []));
}

const DEPT_KEYS = Object.fromEntries(Object.entries(BANKS).filter(([, b]) => b.department).map(([k, b]) => [b.department, k]));

/**
 * The questions for a new attempt: { title, questions } or { error, status }.
 * Built-in department quiz: as many questions as the built-in bank has (20). Quiz Builder questions of that
 * department come first: with at least 20 of them the attempt is all new questions and people get different
 * sets (rotating by user id) so every new question gets used; with fewer, all of them plus random built-in ones.
 */
async function pickQuestions(key, userId) {
  const bank = BANKS[key];
  if (bank) {
    const base = bank.questions;
    if (!bank.department) return { title: bank.title, questions: shuffle(base.slice()) };
    const ai = await publishedQuestions(bank.department);
    const size = base.length;
    let pick;
    if (ai.length < size) pick = ai.concat(shuffle(base.slice()).slice(0, size - ai.length));
    else {
      const order = shuffle(ai.slice(), seeded(hash(ai.map((q) => q.q).join('|'))));
      const sets = Math.ceil(order.length / size), start = (Number(userId) % sets) * size;
      pick = Array.from({ length: size }, (_, i) => order[(start + i) % order.length]);
    }
    return { title: bank.title, questions: shuffle(pick) };
  }
  const m = /^dbq(\d+)$/.exec(key);
  if (!m) return { error: 'Unknown quiz.', status: 404 };
  const { rows } = await pool.query(
    `SELECT title, department, questions, per_attempt FROM quizzes WHERE id = $1 AND status = 'published'`, [parseId(m[1])]);
  const q = rows[0];
  if (!q || !q.questions.length) return { error: 'This quiz is not available.', status: 404 };
  if (DEPT_KEYS[q.department]) return { error: 'These questions are part of the department quiz.', status: 400 };
  const all = shuffle(q.questions.slice());
  const n = q.per_attempt > 0 && q.per_attempt < all.length ? q.per_attempt : all.length;
  return { title: q.title, questions: all.slice(0, n) };
}

/** Closes an attempt and saves its result (once). Returns the result row. */
async function finishAttempt(a, user, endReason) {
  const total = a.questions.length;
  const ended = !!endReason;
  const reason = endReason || a.reason || null;
  const upd = await pool.query(
    `UPDATE exam_attempts SET status = 'done', finished_at = now(), reason = $2 WHERE id = $1 AND status = 'open' RETURNING id`,
    [a.id, reason]);
  if (!upd.rowCount) return existingResult(a.id);
  const score = Math.round((a.correct / total) * 100);
  const { rows } = await pool.query(
    `INSERT INTO quiz_results (name, quiz, correct, total, score, passed, user_id, left_count, ended_early, end_reason, attempt_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING id, quiz, correct, total, score, passed, left_count, ended_early, end_reason, created_at`,
    [user.full_name, a.quiz_title, a.correct, total, score, score >= PASS_PERCENT, user.id, a.left_count, ended, reason, a.id]);
  return rows[0];
}

async function existingResult(attemptId) {
  const { rows } = await pool.query(
    `SELECT id, quiz, correct, total, score, passed, left_count, ended_early, end_reason, created_at
       FROM quiz_results WHERE attempt_id = $1`, [attemptId]);
  return rows[0] || null;
}

async function loadAttempt(id, user) {
  const { rows } = await pool.query('SELECT * FROM exam_attempts WHERE id = $1 AND user_id = $2', [id, user.id]);
  return rows[0] || null;
}

export default function handler(req, res) {
  return withErrors(req, res, async () => {
    const { role, user } = await getAuth(req);
    if (!role || role === 'pending' || !user) return res.status(401).json({ error: 'Please sign in.' });
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
    const body = parseBody(req);
    if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });
    const action = req.query?.action;

    if (action === 'start') {
      const key = cleanLine(body.quiz, 40);
      const picked = await pickQuestions(key, user.id);
      if (picked.error) return res.status(picked.status).json({ error: picked.error });
      if (role === 'admin') { // admins can try quizzes as often as they like; their tries are not kept
        await pool.query('DELETE FROM quiz_results WHERE attempt_id IN (SELECT id FROM exam_attempts WHERE user_id = $1 AND quiz_key = $2)', [user.id, key]);
        await pool.query('DELETE FROM exam_attempts WHERE user_id = $1 AND quiz_key = $2', [user.id, key]);
      } else {
        const prev = await pool.query('SELECT * FROM exam_attempts WHERE user_id = $1 AND quiz_key = $2', [user.id, key]);
        if (prev.rows[0]?.status === 'open') {
          await finishAttempt(prev.rows[0], user, 'Quiz ended: left the quiz without finishing (the page was closed or reloaded).');
        }
        const taken = prev.rows.length ||
          (await pool.query('SELECT 1 FROM quiz_results WHERE user_id = $1 AND quiz = $2 LIMIT 1', [user.id, picked.title])).rows.length;
        if (taken) return res.status(409).json({ error: 'You have already taken this quiz. Each quiz can be taken only once — please contact your supervisor if you need another try.' });
      }
      const questions = mixOptions(picked.questions);
      let ins;
      try {
        ins = await pool.query(
          `INSERT INTO exam_attempts (user_id, quiz_key, quiz_title, questions) VALUES ($1, $2, $3, $4::jsonb) RETURNING id`,
          [user.id, key, picked.title, JSON.stringify(questions)]);
      } catch (err) {
        if (err.code === '23505') return res.status(409).json({ error: 'You have already started this quiz.' });
        throw err;
      }
      return res.status(201).json({
        attempt: String(ins.rows[0].id), title: picked.title,
        questions: questions.map((q) => ({ q: q.q, opts: q.opts })),
      });
    }

    const id = parseId(body.attempt);
    if (!id) return res.status(400).json({ error: 'attempt is required.' });
    const a = await loadAttempt(id, user);
    if (!a) return res.status(404).json({ error: 'Quiz attempt not found.' });

    if (action === 'answer') {
      if (a.status !== 'open') return res.status(409).json({ error: 'This quiz has already ended.', result: await existingResult(a.id) });
      const index = Number(body.index), choice = Number(body.choice);
      const answered = a.answers.length;
      if (index !== answered) return res.status(409).json({ error: 'Answer the questions in order; answers cannot be changed.' });
      const q = a.questions[index];
      if (!q || !Number.isInteger(choice) || choice < 0 || choice >= q.opts.length) return res.status(400).json({ error: 'Invalid answer.' });
      const correct = choice === q.ans;
      const upd = await pool.query(
        `UPDATE exam_attempts SET answers = answers || $2::jsonb, correct = correct + $3
          WHERE id = $1 AND status = 'open' AND jsonb_array_length(answers) = $4 RETURNING id`,
        [a.id, JSON.stringify([choice]), correct ? 1 : 0, answered]);
      if (!upd.rowCount) return res.status(409).json({ error: 'Answer the questions in order; answers cannot be changed.' });
      return res.status(200).json({ correct, ans: q.ans, exp: q.exp || '', answered: answered + 1, total: a.questions.length });
    }

    if (action === 'leave') {
      if (a.status !== 'open') return res.status(200).json({ ended: true, result: await existingResult(a.id) });
      const why = cleanLine(body.reason, 160) || 'Left the quiz screen.';
      const { rows } = await pool.query(
        `UPDATE exam_attempts SET left_count = left_count + 1 WHERE id = $1 AND status = 'open' RETURNING left_count`, [a.id]);
      const left = rows[0]?.left_count ?? a.left_count + 1;
      if (left < MAX_LEAVES && body.force !== true) {
        await pool.query('UPDATE exam_attempts SET reason = $2 WHERE id = $1', [a.id, 'Warned once: ' + why]);
        return res.status(200).json({ warned: true, left });
      }
      const fresh = await loadAttempt(a.id, user);
      const reason = (left >= MAX_LEAVES ? 'Quiz ended — left the quiz screen a 2nd time: ' : 'Quiz ended: ') + why;
      return res.status(200).json({ ended: true, result: await finishAttempt(fresh, user, reason) });
    }

    if (action === 'finish') {
      if (a.status !== 'open') return res.status(200).json({ result: await existingResult(a.id) });
      if (a.answers.length < a.questions.length) return res.status(400).json({ error: 'Answer every question first.' });
      return res.status(200).json({ result: await finishAttempt(a, user, null) });
    }

    return res.status(400).json({ error: 'Unknown action.' });
  });
}
