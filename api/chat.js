// "Ask the Manual" chatbot. Every signed-in user can ask a question about the manual; the server finds the parts
// of the manual that fit it (api/_manual-search.js) and queues them with the question for the AI on the office
// Mac mini (job kind 'chat' in api/ai-quiz.js, answered before any other job). The page asks for the answer
// every few seconds. Questions and answers are kept 30 days.
//
//   POST /api/chat  { question, history?: [{ q, a }], phi_confirmed?, tz? }  → 201 { chat: { id, status, sources } }
//        a question about the person's own quiz results is answered at once from the database, without the AI and
//        without saving it (api/_my-results.js)  → 200 { chat: { id: null, status: 'answered', answer, sources } }
//   GET  /api/chat?id=5                         { chat: { id, status, answer, sources, error, job } }  (own questions)
//   POST /api/chat?action=cancel&id=5           stop waiting for an answer

import { pool, getAuth, audit, findPhi, parseBody, parseId, cleanText, withErrors } from './_lib.js';
import { clearIdle } from './_queue.js';
import { searchManual } from './_manual-search.js';
import { answerResults } from './_my-results.js';

const MAX_QUESTION = 1000;
const PER_HOUR = 40; // questions per person per hour

/** The sources as the page needs them (no text). */
const publicSources = (sources) => sources.map(({ n, panel, dept, card, title }) => ({ n, panel, dept, card, title }));

async function ask(req, res, user, admin) {
  const body = parseBody(req);
  if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });
  const question = cleanText(body.question, MAX_QUESTION + 1).replace(/\s+/g, ' ');
  if (question.length < 2) return res.status(400).json({ error: 'Type a question first.' });
  if (question.length > MAX_QUESTION) return res.status(400).json({ error: `Please keep the question under ${MAX_QUESTION} characters.` });
  const phi = findPhi(question);
  if (phi.length && body.phi_confirmed !== true) {
    return res.status(422).json({ error: `This question may contain patient information (${phi.join(', ')}). Please ask without patient details.`, phi });
  }

  const lastQ = Array.isArray(body.history) && body.history.length ? cleanText(body.history[body.history.length - 1]?.q, 500) : '';
  const results = await answerResults({ question, lastQ, user, admin, tz: cleanText(body.tz, 60) });
  if (results) return res.status(200).json({ chat: { id: null, status: 'answered', ...results } });

  const busy = await pool.query(
    `SELECT count(*) FILTER (WHERE status = 'pending')::int AS waiting, count(*)::int AS lately
       FROM chat_questions WHERE user_id = $1 AND created_at > now() - interval '1 hour'`, [user.id]
  );
  if (busy.rows[0].waiting) return res.status(409).json({ error: 'Please wait for the answer to your last question.' });
  if (busy.rows[0].lately >= PER_HOUR) return res.status(429).json({ error: 'You have asked a lot of questions this hour. Please try again a little later.' });

  // the last two questions and answers, so a follow-up ("and their fax?") makes sense
  const history = (Array.isArray(body.history) ? body.history : []).slice(-2)
    .map((h) => `Q: ${cleanText(h?.q, 500).replace(/\s+/g, ' ')}\nA: ${cleanText(h?.a, 1200)}`).join('\n\n');
  const sources = await searchManual(question, lastQ);

  const client = await pool.connect();
  let id;
  try {
    await client.query('BEGIN');
    const ins = await client.query(
      `INSERT INTO chat_questions (user_id, question, history, sources) VALUES ($1, $2, $3, $4) RETURNING id`,
      [user.id, question, history, JSON.stringify(sources)]
    );
    id = ins.rows[0].id;
    await client.query(`INSERT INTO ai_jobs (kind, chat_id, count, requested_by) VALUES ('chat', $1, 0, $2)`, [id, user.id]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  await clearIdle();
  if (phi.length) await audit(user, 'chat.phi_confirmed', phi.join(', '));
  // now and then: forget questions older than 30 days
  if (Math.random() < 0.05) await pool.query(`DELETE FROM chat_questions WHERE created_at < now() - interval '30 days'`);
  return res.status(201).json({ chat: { id, status: 'pending', sources: publicSources(sources) } });
}

async function own(id, user, admin) {
  const { rows } = await pool.query('SELECT * FROM chat_questions WHERE id = $1', [id]);
  const c = rows[0];
  if (!c || (!admin && String(c.user_id) !== String(user.id))) return null;
  return c;
}

async function show(res, id, user, admin) {
  const c = await own(id, user, admin);
  if (!c) return res.status(404).json({ error: 'Question not found.' });
  const out = {
    id: c.id, status: c.status, answer: c.answer, error: c.error,
    sources: publicSources(JSON.parse(c.sources || '[]')),
  };
  if (c.status === 'pending') {
    const j = await pool.query(`SELECT status FROM ai_jobs WHERE chat_id = $1 ORDER BY id DESC LIMIT 1`, [id]);
    out.job = j.rows[0]?.status || null;
    if (out.job === 'queued') {
      await clearIdle(); // someone is waiting: make sure the worker sees the job
      const ahead = await pool.query(`SELECT count(*)::int AS n FROM ai_jobs WHERE status = 'working' AND kind <> 'chat'`);
      out.busy = ahead.rows[0].n > 0; // the AI is in the middle of a longer task (a quiz or a content update)
    }
  }
  return res.status(200).json({ chat: out });
}

async function cancel(res, id, user, admin) {
  const c = await own(id, user, admin);
  if (!c) return res.status(404).json({ error: 'Question not found.' });
  await pool.query(`UPDATE chat_questions SET status = 'cancelled' WHERE id = $1 AND status = 'pending'`, [id]);
  await pool.query(
    `UPDATE ai_jobs SET status = 'cancelled', finished_at = now(), updated_at = now() WHERE chat_id = $1 AND status IN ('queued', 'working')`, [id]
  );
  return res.status(200).json({ ok: true });
}

export default function handler(req, res) {
  return withErrors(req, res, async () => {
    const { role, user } = await getAuth(req);
    if (!role || role === 'pending' || !user) return res.status(401).json({ error: 'Please sign in.' });
    const admin = role === 'admin';
    const id = req.query?.id !== undefined ? parseId(req.query.id) : undefined;
    if (id === null) return res.status(400).json({ error: 'Invalid id.' });
    if (req.method === 'GET') {
      if (!id) return res.status(400).json({ error: 'id is required.' });
      return show(res, id, user, admin);
    }
    if (req.method === 'POST') {
      if (req.query?.action === 'cancel') {
        if (!id) return res.status(400).json({ error: 'id is required.' });
        return cancel(res, id, user, admin);
      }
      return ask(req, res, user, admin);
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  });
}
