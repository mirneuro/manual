// AI work through a job queue: quiz generation (kind 'quiz') and content updates of the manual (kind 'content'
// rewrites one card; kind 'newcard' writes a new card; kind 'newdept' writes a new department; kind 'route' first picks the cards when the admin did not
// choose one, and may propose new cards; see api/content.js; and the chatbot's answers (kind 'chat', api/chat.js);
// the result waits for an admin's approval there).
//
// The AI model (Ollama on the practice's Mac mini) is never reachable from the internet. Instead a small
// worker on the Mac asks this API for work, runs the model locally, and sends the reply back. The quiz is
// saved as a DRAFT (source 'ai') for an admin to review before publishing.
//
// Admin (signed-in admin, or the x-admin-password header):
//   GET    /api/ai-quiz              { jobs }  quiz jobs queued/working, plus those finished in the last day
//   GET    /api/ai-quiz?id=5         { job }
//   POST   /api/ai-quiz              { material_id, count? }  → 201 { job }  (queues a job)
//   DELETE /api/ai-quiz?id=5         cancel a job that has not finished
//
// Worker (x-api-key: QUIZ_API_KEY):
//   POST   /api/ai-quiz?action=claim          → { job: null } or { job: { id, material_title, request } }
//          request = OpenAI-compatible chat body (model, messages, ...) to send to the local model
//   POST   /api/ai-quiz?action=complete&id=5  { reply }  the model's text → { quiz_id, question_count, skipped }
//   POST   /api/ai-quiz?action=fail&id=5      { error }   → the job is retried once, then marked failed
//
// The worker polls every few seconds. So that those polls do not keep the Neon database awake (its free plan
// has a monthly compute limit), an "idle" marker is kept in Vercel's Runtime Cache: while it is set, a poll
// is answered without touching the database. Queuing a job removes the marker. The marker expires after
// IDLE_TTL seconds anyway, so a lost cache update only delays a job, it never loses it.
//
// Optional environment variables: AI_MODEL (default gpt-oss:20b), AI_REASONING_EFFORT (low|medium|high,
// default medium), AI_MAX_INPUT_CHARS (default 40000).

import {
  pool, getAuth, parseBody, parseId, cleanLine, cleanText, validateQuestions, withErrors,
} from './_lib.js';
import { isMarkedIdle, markIdle, clearIdle } from './_queue.js';
import {
  buildContentMessages, parseContentReply, checkSection, buildRouteMessages, parseRouteReply, sameText,
  buildNewCardMessages, checkNewCard, cardTitle, exampleCard, setCardTitle,
  buildNewDeptMessages, parseDeptReply, cleanDeptMeta, deptPage, checkNewDept, readSource, findSection, sha, MAX_CARD_CHARS,
} from './_content.js';
import { buildChatMessages, cleanAnswer } from './_manual-search.js';
import { undashText } from './_undash.js';

const MIN_COUNT = 3;
const MAX_COUNT = 40; // room for a bigger bank, so each attempt can draw a different set
const MAX_ATTEMPTS = 2;
const STALE_MINUTES = 20;     // a job "working" longer than this is given back (or failed)
const JOB_COLUMNS = `id, material_id, count, status, attempts, quiz_id, error, created_at, started_at, finished_at,
  (SELECT title FROM training_materials m WHERE m.id = ai_jobs.material_id) AS material_title`;

function settings() {
  return {
    model: (process.env.AI_MODEL || 'gpt-oss:20b').trim(),
    effort: ['low', 'medium', 'high'].includes(process.env.AI_REASONING_EFFORT) ? process.env.AI_REASONING_EFFORT : 'medium',
    maxInput: Number(process.env.AI_MAX_INPUT_CHARS) > 0 ? Number(process.env.AI_MAX_INPUT_CHARS) : 40_000,
  };
}

// ── Prompt ──
function buildMessages(material, count, truncated) {
  const system = [
    'You write multiple-choice training quizzes for staff of a neurology medical practice.',
    'Use ONLY facts stated in the training material. Do not invent policies, numbers or names.',
    `Write exactly ${count} questions. Each question has 4 answer options and exactly ONE option that is clearly correct;`,
    'the other three must be clearly wrong according to the material (no "all of the above", no partially correct options).',
    'Test practical knowledge staff need on the job. Keep questions and options short and unambiguous.',
    'Give a one-sentence explanation of why the correct answer is right.',
    'Reply with JSON only, no other text, in this exact shape:',
    '{"questions":[{"q":"question text","opts":["option A","option B","option C","option D"],"ans":0,"exp":"explanation"}]}',
    '"ans" is the 0-based index of the correct option in "opts".',
  ].join('\n');
  const user = [
    `Training material: ${material.title}`,
    material.department ? `Department: ${material.department}` : '',
    truncated ? '(The material was shortened; write questions only about the part shown.)' : '',
    '',
    '<material>',
    material.content,
    '</material>',
  ].filter((l) => l !== '').join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** Pulls the questions out of the model's reply (it may add code fences or text around the JSON). */
function parseReply(text) {
  const s = String(text || '').replace(/```(?:json)?/gi, '');
  const tryParse = (from, to) => { try { return JSON.parse(s.slice(from, to + 1)); } catch { return null; } };
  const obj = tryParse(s.indexOf('{'), s.lastIndexOf('}'));
  if (Array.isArray(obj?.questions)) return obj.questions;
  const arr = tryParse(s.indexOf('['), s.lastIndexOf(']'));
  return Array.isArray(arr) ? arr : null;
}

// ── Worker actions ──
async function claim(res) {
  if (await isMarkedIdle()) return res.status(200).json({ job: null });

  // Chat questions nobody is waiting for any more (the page gives up after a few minutes)
  await pool.query(
    `WITH old AS (UPDATE ai_jobs SET status = 'cancelled', finished_at = now(), updated_at = now()
                   WHERE kind = 'chat' AND status = 'queued' AND created_at < now() - interval '10 minutes' RETURNING chat_id)
     UPDATE chat_questions SET status = 'cancelled' WHERE id IN (SELECT chat_id FROM old) AND status = 'pending'`
  );
  // Jobs whose worker vanished: fail them after MAX_ATTEMPTS, otherwise they are picked up again below.
  const stale = await pool.query(
    `UPDATE ai_jobs SET status = 'failed', error = 'The AI worker stopped before finishing.', finished_at = now(), updated_at = now()
      WHERE status = 'working' AND started_at < now() - interval '${STALE_MINUTES} minutes' AND attempts >= $1
      RETURNING update_id, chat_id`,
    [MAX_ATTEMPTS]
  );
  for (const r of stale.rows) {
    if (r.update_id) await contentFailed(r.update_id, 'The AI worker stopped before finishing.');
    if (r.chat_id) await chatFailed(r.chat_id, 'The AI worker stopped before finishing.');
  }
  // (prev_error: why the last try was refused, so the AI can avoid it this time)
  const { rows } = await pool.query(
    `WITH c AS (
       SELECT id, error FROM ai_jobs
        WHERE status = 'queued' OR (status = 'working' AND started_at < now() - interval '${STALE_MINUTES} minutes')
        ORDER BY (kind = 'chat') DESC, id LIMIT 1 FOR UPDATE SKIP LOCKED)  -- someone is waiting for a chat answer: first
     UPDATE ai_jobs j SET status = 'working', attempts = j.attempts + 1, started_at = now(), error = '', updated_at = now()
       FROM c WHERE j.id = c.id
     RETURNING j.id, j.material_id, j.count, j.kind, j.update_id, j.chat_id, j.attempts, c.error AS prev_error`
  );
  const job = rows[0];
  if (!job) {
    const busy = await pool.query(`SELECT 1 FROM ai_jobs WHERE status IN ('queued', 'working') LIMIT 1`);
    if (!busy.rows.length) await markIdle();
    return res.status(200).json({ job: null });
  }

  const cfg = settings();
  if (job.kind === 'route') {
    const u = await pool.query('SELECT department, scan, info FROM content_updates WHERE id = $1', [job.update_id]);
    if (!u.rows.length) { await pool.query(`UPDATE ai_jobs SET status = 'cancelled', finished_at = now() WHERE id = $1`, [job.id]); return res.status(200).json({ job: null }); }
    return res.status(200).json({
      job: {
        id: job.id,
        material_title: `Content update: finding the cards in ${u.rows[0].department}`,
        truncated: false,
        request: {
          model: cfg.model,
          reasoning_effort: cfg.effort,
          messages: buildRouteMessages(u.rows[0]),
          response_format: { type: 'json_object' },
          temperature: 0.1,
        },
      },
    });
  }
  if (job.kind === 'content') {
    const u = await pool.query('SELECT department, card_title, old_html, info FROM content_updates WHERE id = $1', [job.update_id]);
    if (!u.rows.length) { await pool.query(`UPDATE ai_jobs SET status = 'cancelled', finished_at = now() WHERE id = $1`, [job.id]); return res.status(200).json({ job: null }); }
    const upd = u.rows[0];
    return res.status(200).json({
      job: {
        id: job.id,
        material_title: `Content update: ${upd.department} → ${upd.card_title}`,
        truncated: false,
        request: {
          model: cfg.model,
          reasoning_effort: 'low', // mostly copying the card; little reasoning needed, and much faster
          messages: withRetryNote(buildContentMessages(upd), job),
          temperature: 0.1,
        },
      },
    });
  }
  if (job.kind === 'chat') {
    const c = await pool.query('SELECT question, history, sources FROM chat_questions WHERE id = $1', [job.chat_id]);
    if (!c.rows.length) { await pool.query(`UPDATE ai_jobs SET status = 'cancelled', finished_at = now() WHERE id = $1`, [job.id]); return res.status(200).json({ job: null }); }
    const q = c.rows[0];
    return res.status(200).json({
      job: {
        id: job.id,
        material_title: 'Chat: ' + q.question.slice(0, 60),
        truncated: false,
        request: {
          model: cfg.model,
          reasoning_effort: 'low', // someone is waiting: answer fast
          messages: buildChatMessages({ question: q.question, history: q.history, sources: JSON.parse(q.sources || '[]') }),
          temperature: 0.2,
        },
      },
    });
  }
  if (job.kind === 'newdept') {
    const u = await pool.query('SELECT department, title_fixed, scan, example_html, info FROM content_updates WHERE id = $1', [job.update_id]);
    if (!u.rows.length) { await pool.query(`UPDATE ai_jobs SET status = 'cancelled', finished_at = now() WHERE id = $1`, [job.id]); return res.status(200).json({ job: null }); }
    return res.status(200).json({
      job: {
        id: job.id,
        material_title: 'Content update: new department',
        truncated: false,
        request: { model: cfg.model, reasoning_effort: cfg.effort, messages: withRetryNote(buildNewDeptMessages(u.rows[0]), job), temperature: 0.2 },
      },
    });
  }
  if (job.kind === 'newcard') {
    const u = await pool.query('SELECT department, card_title, title_fixed, note, scan, example_html, info FROM content_updates WHERE id = $1', [job.update_id]);
    if (!u.rows.length) { await pool.query(`UPDATE ai_jobs SET status = 'cancelled', finished_at = now() WHERE id = $1`, [job.id]); return res.status(200).json({ job: null }); }
    const upd = u.rows[0];
    return res.status(200).json({
      job: {
        id: job.id,
        material_title: `Content update: ${upd.department} → new card`,
        truncated: false,
        request: {
          model: cfg.model,
          reasoning_effort: cfg.effort, // writing, not copying: give it the normal thinking time
          messages: withRetryNote(buildNewCardMessages(upd), job),
          temperature: 0.2,
        },
      },
    });
  }
  const m = await pool.query('SELECT id, title, department, content FROM training_materials WHERE id = $1', [job.material_id]);
  const material = m.rows[0];
  const truncated = material.content.length > cfg.maxInput;
  if (truncated) material.content = material.content.slice(0, cfg.maxInput);
  return res.status(200).json({
    job: {
      id: job.id,
      material_title: material.title,
      truncated,
      request: {
        model: cfg.model,
        reasoning_effort: cfg.effort,
        messages: buildMessages(material, job.count, truncated),
        response_format: { type: 'json_object' },
        temperature: 0.3,
      },
    },
  });
}

async function complete(req, res, id) {
  const body = parseBody(req);
  if (!body || typeof body.reply !== 'string') return res.status(400).json({ error: 'reply (text) is required.' });
  const k = await pool.query('SELECT kind, update_id, chat_id FROM ai_jobs WHERE id = $1', [id]);
  if (k.rows[0]?.kind === 'content') return completeContent(res, id, k.rows[0].update_id, body.reply);
  if (k.rows[0]?.kind === 'route') return completeRoute(res, id, k.rows[0].update_id, body.reply);
  if (k.rows[0]?.kind === 'newcard') return completeNewCard(res, id, k.rows[0].update_id, body.reply);
  if (k.rows[0]?.kind === 'newdept') return completeNewDept(res, id, k.rows[0].update_id, body.reply);
  if (k.rows[0]?.kind === 'chat') return completeChat(res, id, k.rows[0].chat_id, body.reply);
  const { rows } = await pool.query(
    `SELECT j.id, j.status, j.count, m.id AS material_id, m.title, m.department, length(m.content) AS chars
       FROM ai_jobs j JOIN training_materials m ON m.id = j.material_id WHERE j.id = $1`, [id]
  );
  const job = rows[0];
  if (!job) return res.status(404).json({ error: 'Job not found.' });
  if (job.status !== 'working') return res.status(409).json({ error: `Job is ${job.status}; the reply was discarded.` });

  const list = parseReply(body.reply);
  const questions = [];
  let skipped = 0;
  for (const item of (list || []).slice(0, MAX_COUNT)) {
    const v = validateQuestions([noDashes(item)]);
    if (v.error) skipped++; else questions.push(v.questions[0]);
  }
  if (!questions.length) {
    console.error('AI reply without usable questions:', body.reply.slice(0, 500));
    return fail(res, id, 'The AI did not return usable questions.');
  }

  const truncated = job.chars > settings().maxInput;
  const description = cleanText(
    `AI-generated from “${job.title}”${truncated ? ' (first part of the material)' : ''}. Review every answer before publishing.`, 2000
  );
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ins = await client.query(
      `INSERT INTO quizzes (title, department, description, material_id, questions, status, source)
       VALUES ($1, $2, $3, $4, $5::jsonb, 'draft', 'ai') RETURNING id`,
      [cleanLine(`${job.title}: AI Quiz`, 200), job.department, description, job.material_id, JSON.stringify(questions)]
    );
    const upd = await client.query(
      `UPDATE ai_jobs SET status = 'done', quiz_id = $2, error = $3, finished_at = now(), updated_at = now()
        WHERE id = $1 AND status = 'working'`,
      [id, ins.rows[0].id, skipped ? `${skipped} unusable question(s) left out.` : '']
    );
    if (!upd.rowCount) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Job was cancelled.' }); }
    await client.query('COMMIT');
    return res.status(200).json({ quiz_id: ins.rows[0].id, question_count: questions.length, skipped });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ── Content updates ──
/** On a second try, tells the AI why its first answer was refused. */
function withRetryNote(messages, job) {
  if (job.attempts < 2 || !job.prev_error) return messages;
  const last = messages[messages.length - 1];
  return [...messages.slice(0, -1), { ...last, content: `${last.content}\n\nYour previous answer was refused: ${job.prev_error} Follow the rules and the building blocks exactly this time.` }];
}

async function contentFailed(updateId, message) {
  await pool.query(
    `UPDATE content_updates SET status = 'failed', error = $2, updated_at = now() WHERE id = $1 AND status = 'pending'`,
    [updateId, cleanLine(message, 500)]
  );
}

/** A quiz question from the AI with its long dashes turned into normal punctuation. */
function noDashes(x) {
  if (typeof x === 'string') return undashText(x);
  if (Array.isArray(x)) return x.map(noDashes);
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, noDashes(v)]));
  return x;
}

async function completeContent(res, id, updateId, reply) {
  const u = await pool.query('SELECT old_html FROM content_updates WHERE id = $1', [updateId]);
  if (!u.rows.length) return res.status(404).json({ error: 'Content update not found.' });
  const parsed = parseContentReply(reply);
  if (!parsed) {
    console.error('AI content reply without a card:', reply.slice(0, 500));
    return fail(res, id, 'The AI did not return the updated card.');
  }
  const problems = checkSection(u.rows[0].old_html, parsed.html);
  if (problems.length) return fail(res, id, problems[0]);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const job = await client.query(
      `UPDATE ai_jobs SET status = 'done', finished_at = now(), updated_at = now() WHERE id = $1 AND status = 'working'`, [id]
    );
    if (!job.rowCount) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Job was cancelled.' }); }
    const same = sameText(u.rows[0].old_html, parsed.html);
    await client.query(
      `UPDATE content_updates SET status = $4, new_html = $2, changes = $3, error = '', updated_at = now()
        WHERE id = $1 AND status = 'pending'`,
      [updateId, parsed.html, same ? 'This card already contains the new information.' : parsed.changes, same ? 'no_change' : 'ready']
    );
    await client.query('COMMIT');
    return res.status(200).json({ status: 'ready', update_id: updateId });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ── Chat ──
async function chatFailed(chatId, message) {
  await pool.query(
    `UPDATE chat_questions SET status = 'failed', error = $2 WHERE id = $1 AND status = 'pending'`, [chatId, cleanLine(message, 300)]
  );
}

async function completeChat(res, id, chatId, reply) {
  const c = await pool.query('SELECT sources FROM chat_questions WHERE id = $1', [chatId]);
  if (!c.rows.length) return res.status(404).json({ error: 'Question not found.' });
  const answer = cleanAnswer(reply, JSON.parse(c.rows[0].sources || '[]').length);
  if (!answer) return fail(res, id, 'The AI gave an empty answer.');
  const job = await pool.query(
    `UPDATE ai_jobs SET status = 'done', finished_at = now(), updated_at = now() WHERE id = $1 AND status = 'working'`, [id]
  );
  if (!job.rowCount) return res.status(409).json({ error: 'Job was cancelled.' });
  await pool.query(
    `UPDATE chat_questions SET status = 'answered', answer = $2, error = '', answered_at = now() WHERE id = $1 AND status = 'pending'`,
    [chatId, answer]
  );
  return res.status(200).json({ status: 'answered', chat_id: chatId });
}

async function completeNewCard(res, id, updateId, reply) {
  const parsed = parseContentReply(reply);
  if (!parsed) {
    console.error('AI new-card reply without a card:', reply.slice(0, 500));
    return fail(res, id, 'The AI did not return the new card.');
  }
  const u = await pool.query('SELECT card_title, title_fixed FROM content_updates WHERE id = $1', [updateId]);
  if (!u.rows.length) return res.status(404).json({ error: 'Content update not found.' });
  if (u.rows[0].title_fixed) parsed.html = setCardTitle(parsed.html, u.rows[0].card_title); // the admin's own name
  const problems = checkNewCard(parsed.html);
  if (problems.length) return fail(res, id, problems[0]);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const job = await client.query(
      `UPDATE ai_jobs SET status = 'done', finished_at = now(), updated_at = now() WHERE id = $1 AND status = 'working'`, [id]
    );
    if (!job.rowCount) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Job was cancelled.' }); }
    await client.query(
      `UPDATE content_updates SET status = 'ready', new_html = $2, changes = $3, card_title = $4, error = '', updated_at = now()
        WHERE id = $1 AND status = 'pending'`,
      [updateId, parsed.html, parsed.changes, cleanLine(cardTitle(parsed.html), 300)]
    );
    await client.query('COMMIT');
    return res.status(200).json({ status: 'ready', update_id: updateId });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function completeNewDept(res, id, updateId, reply) {
  const u = await pool.query('SELECT department, title_fixed FROM content_updates WHERE id = $1', [updateId]);
  if (!u.rows.length) return res.status(404).json({ error: 'Content update not found.' });
  const parsed = parseDeptReply(reply);
  if (!parsed || !parsed.cards.length) {
    console.error('AI new-department reply not understood:', reply.slice(0, 500));
    return fail(res, id, 'The AI did not return the new department in the expected form.');
  }
  const meta = cleanDeptMeta(parsed.meta, u.rows[0].title_fixed ? u.rows[0].department : '');
  const page = deptPage(meta, parsed.cards);
  const problems = checkNewDept(page, meta);
  if (problems.length) return fail(res, id, problems[0]);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const job = await client.query(
      `UPDATE ai_jobs SET status = 'done', finished_at = now(), updated_at = now() WHERE id = $1 AND status = 'working'`, [id]
    );
    if (!job.rowCount) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Job was cancelled.' }); }
    await client.query(
      `UPDATE content_updates SET status = 'ready', new_html = $2, changes = $3, department = $4, card_title = $4, dept_meta = $5,
              error = '', updated_at = now()
        WHERE id = $1 AND status = 'pending'`,
      [updateId, page, parsed.changes, meta.name, JSON.stringify(meta)]
    );
    await client.query('COMMIT');
    return res.status(200).json({ status: 'ready', update_id: updateId });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// The AI chose the cards: the request becomes one card update per card (the first keeps the request's row).
// New cards it proposed become rows of their own (new_card), each with a 'newcard' job.
async function completeRoute(res, id, updateId, reply) {
  const u = await pool.query('SELECT * FROM content_updates WHERE id = $1', [updateId]);
  const req = u.rows[0];
  if (!req) return res.status(404).json({ error: 'Content update not found.' });
  const parsed = parseRouteReply(reply);
  if (!parsed) {
    console.error('AI route reply not understood:', reply.slice(0, 500));
    return fail(res, id, 'The AI did not say which cards to change.');
  }
  // the cards as they are now; the titles must still match what the AI was shown
  const shown = new Map();
  for (const m of req.scan.matchAll(/^\[card (\d+)\] (.*)$/gm)) shown.set(Number(m[1]), m[2]);
  const { html } = await readSource();
  const picked = [];
  const skipped = [];
  for (const c of parsed.cards) {
    if (!shown.has(c.index)) continue;
    const card = findSection(html, req.panel, c.index);
    if (!card || card.title !== shown.get(c.index)) { skipped.push(`“${shown.get(c.index)}” (the manual changed meanwhile)`); continue; }
    if (card.html.length > MAX_CARD_CHARS) { skipped.push(`“${card.title}” (too big for the AI, update it by hand)`); continue; }
    picked.push({ ...c, card });
  }
  const note = [parsed.note, skipped.length ? 'Not updated: ' + skipped.join('; ') + '.' : ''].filter(Boolean).join(' ');
  const fresh = [];
  for (const n of parsed.newCards) {
    let after = n.after;
    if (after !== null) {
      const anchor = shown.has(after) ? findSection(html, req.panel, after) : null;
      if (!anchor || anchor.title !== shown.get(after)) after = null; // unknown place: at the end of the department
      else fresh.push({ ...n, after, anchorHash: sha(anchor.html) });
    }
    if (after === null) fresh.push({ ...n, after: null, anchorHash: '' });
  }
  const example = fresh.length ? exampleCard(html, req.panel) : '';
  const titles = req.scan.split('\n').filter((l) => /^\[card \d+\] /.test(l)).join('\n');
  // every part of the request, existing cards first; the first one keeps the request's row
  const items = [
    ...picked.map((p) => ({ type: 'content', ...p })),
    ...fresh.map((n) => ({ type: 'newcard', ...n })),
  ];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const job = await client.query(
      `UPDATE ai_jobs SET status = 'done', finished_at = now(), updated_at = now() WHERE id = $1 AND status = 'working'`, [id]
    );
    if (!job.rowCount) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Job was cancelled.' }); }
    if (!items.length) {
      await client.query(
        `UPDATE content_updates SET status = 'no_change', note = $2, error = '', updated_at = now() WHERE id = $1 AND status = 'pending'`,
        [updateId, cleanText(note || 'The AI found nothing in this department that needs to change.', 2000)]
      );
    } else {
      for (let i = 0; i < items.length; i++) {
        const p = items[i];
        const why = cleanText([p.why, i === 0 ? note : ''].filter(Boolean).map((t) => String(t).trim().replace(/([^.!?])$/, '$1.')).join(' '), 2000);
        const row = p.type === 'content'
          ? { index: p.index, title: cleanLine(p.card.title, 300), old: p.card.html, hash: sha(p.card.html), isNew: false, example: '', scan: '' }
          : { index: p.after, title: cleanLine(p.title, 300) || 'New card', old: '', hash: p.anchorHash, isNew: true, example, scan: titles };
        let rowId = updateId;
        if (i === 0) {
          await client.query(
            `UPDATE content_updates SET card_index = $2, card_title = $3, old_html = $4, old_hash = $5, note = $6,
                    new_card = $7, example_html = $8, scan = CASE WHEN $7 THEN $9 ELSE scan END, updated_at = now()
              WHERE id = $1`,
            [updateId, row.index, row.title, row.old, row.hash, why, row.isNew, row.example, row.scan]
          );
        } else {
          const ins = await client.query(
            `INSERT INTO content_updates (panel, card_index, department, card_title, old_html, old_hash, info, file_name,
                                          requested_by, note, group_id, new_card, example_html, scan)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
            [req.panel, row.index, req.department, row.title, row.old, row.hash, req.info,
              req.file_name, req.requested_by, why, updateId, row.isNew, row.example, row.scan]
          );
          rowId = ins.rows[0].id;
        }
        await client.query(
          `INSERT INTO ai_jobs (kind, update_id, count, requested_by) VALUES ($3, $1, 0, $2)`, [rowId, req.requested_by, p.type]
        );
      }
      if (items.length > 1) await client.query('UPDATE content_updates SET group_id = $1 WHERE id = $1', [updateId]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  if (items.length) await clearIdle();
  return res.status(200).json({ status: items.length ? 'routed' : 'no_change', update_id: updateId, cards: picked.length, new_cards: fresh.length });
}

async function fail(res, id, message) {
  const msg = cleanLine(message || 'The AI worker reported an error.', 500);
  const { rows } = await pool.query(
    `UPDATE ai_jobs
        SET status = CASE WHEN attempts < $3 THEN 'queued' ELSE 'failed' END,
            error = $2, finished_at = CASE WHEN attempts < $3 THEN NULL ELSE now() END, updated_at = now()
      WHERE id = $1 AND status = 'working' RETURNING status, update_id, chat_id`,
    [id, msg, MAX_ATTEMPTS]
  );
  if (!rows.length) return res.status(409).json({ error: 'Job is not running.' });
  if (rows[0].status === 'queued') await clearIdle();
  else if (rows[0].update_id) await contentFailed(rows[0].update_id, msg);
  else if (rows[0].chat_id) await chatFailed(rows[0].chat_id, msg);
  return res.status(200).json({ status: rows[0].status });
}

// ── Handler ──
export default function handler(req, res) {
  return withErrors(req, res, async () => {
    const { role, user } = await getAuth(req);
    if (!role || role === 'pending') return res.status(401).json({ error: 'Please sign in.' });
    const id = req.query?.id !== undefined ? parseId(req.query.id) : undefined;
    if (id === null) return res.status(400).json({ error: 'Invalid id.' });
    const action = req.query?.action;

    if (role === 'api') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
      if (action === 'claim') return claim(res);
      if (!id) return res.status(400).json({ error: 'id is required.' });
      if (action === 'complete') return complete(req, res, id);
      if (action === 'fail') return fail(res, id, parseBody(req)?.error);
      return res.status(400).json({ error: 'Unknown action.' });
    }
    if (role !== 'admin') return res.status(403).json({ error: 'Admins only.' });

    if (req.method === 'GET') {
      if (id) {
        const { rows } = await pool.query(`SELECT ${JOB_COLUMNS} FROM ai_jobs WHERE id = $1`, [id]);
        if (!rows.length) return res.status(404).json({ error: 'Job not found.' });
        if (rows[0].status === 'queued') await clearIdle(); // a waiting admin keeps the queue visible to the worker
        return res.status(200).json({ job: rows[0] });
      }
      const { rows } = await pool.query(
        `SELECT ${JOB_COLUMNS} FROM ai_jobs
          WHERE kind = 'quiz' AND (status IN ('queued', 'working') OR finished_at > now() - interval '1 day')
          ORDER BY id DESC LIMIT 50`
      );
      return res.status(200).json({ jobs: rows });
    }

    if (req.method === 'POST') {
      const body = parseBody(req);
      if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });
      const materialId = parseId(body.material_id);
      if (!materialId) return res.status(400).json({ error: 'material_id is required.' });
      const count = Math.min(MAX_COUNT, Math.max(MIN_COUNT, Math.round(Number(body.count) || 10)));
      const m = await pool.query('SELECT 1 FROM training_materials WHERE id = $1', [materialId]);
      if (!m.rows.length) return res.status(404).json({ error: 'Material not found.' });
      const active = await pool.query(
        `SELECT id FROM ai_jobs WHERE material_id = $1 AND status IN ('queued', 'working') LIMIT 1`, [materialId]
      );
      if (active.rows.length) return res.status(409).json({ error: 'An AI quiz for this material is already being made.' });
      const { rows } = await pool.query(
        `INSERT INTO ai_jobs (material_id, count, requested_by) VALUES ($1, $2, $3) RETURNING ${JOB_COLUMNS}`,
        [materialId, count, user?.id ?? null]
      );
      await clearIdle();
      return res.status(201).json({ job: rows[0] });
    }

    if (req.method === 'DELETE') {
      if (!id) return res.status(400).json({ error: 'id is required.' });
      const { rows } = await pool.query(
        `UPDATE ai_jobs SET status = 'cancelled', finished_at = now(), updated_at = now()
          WHERE id = $1 AND status IN ('queued', 'working') RETURNING ${JOB_COLUMNS}`, [id]
      );
      if (!rows.length) return res.status(409).json({ error: 'This job has already finished.' });
      return res.status(200).json({ job: rows[0] });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  });
}
