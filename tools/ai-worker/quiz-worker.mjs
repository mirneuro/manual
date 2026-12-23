#!/usr/bin/env node
// AI quiz worker for the practice's Mac mini.
//
// Asks the manual for queued AI-quiz jobs, runs each one on the local Ollama model, and sends the reply
// back. Only outgoing HTTPS requests are made: nothing on this Mac has to be reachable from the internet.
//
// Requirements: Node.js 18 or newer, Ollama running locally with the model pulled. No npm packages.
//
// Settings (environment variables):
//   MANUAL_URL     the live manual, e.g. https://your-manual.vercel.app        (required)
//   QUIZ_API_KEY   same value as QUIZ_API_KEY in the Vercel project settings    (required)
//   OLLAMA_URL     default http://127.0.0.1:11434/v1  (any OpenAI-compatible endpoint)
//   AI_MODEL       overrides the model the manual asks for (default: use the manual's, gpt-oss:20b)
//   POLL_SECONDS   how often to ask for work, default 15
//   JOB_TIMEOUT_MINUTES  give up on one model call after this long, default 18
//
// Run:  MANUAL_URL=... QUIZ_API_KEY=... node quiz-worker.mjs
// Keep it running with launchd (see README.md next to this file).

const MANUAL_URL = (process.env.MANUAL_URL || '').replace(/\/+$/, '');
const API_KEY = process.env.QUIZ_API_KEY || '';
const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434/v1').replace(/\/+$/, '');
const MODEL_OVERRIDE = process.env.AI_MODEL || '';
const POLL_MS = Math.max(5, Number(process.env.POLL_SECONDS) || 15) * 1000;
const JOB_TIMEOUT_MS = Math.max(1, Number(process.env.JOB_TIMEOUT_MINUTES) || 18) * 60_000;

if (!MANUAL_URL || !API_KEY) {
  console.error('Set MANUAL_URL and QUIZ_API_KEY.');
  process.exit(1);
}

const log = (...a) => console.log(new Date().toISOString(), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let stopping = false;
process.on('SIGTERM', () => { stopping = true; });
process.on('SIGINT', () => { stopping = true; });

async function manual(action, id, body) {
  const url = `${MANUAL_URL}/api/ai-quiz?action=${action}${id ? `&id=${id}` : ''}`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(60_000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`manual ${action}: ${r.status} ${data.error || ''}`.trim());
  return data;
}

/** Calls the local model with streaming (so no HTTP timeout hits a long answer) and returns the text. */
async function runModel(request) {
  const body = { ...request, stream: true };
  if (MODEL_OVERRIDE) body.model = MODEL_OVERRIDE;
  const r = await fetch(`${OLLAMA_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ollama' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(JOB_TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`model returned ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`);
  let text = '';
  let buffer = '';
  const decoder = new TextDecoder();
  for await (const chunk of r.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') continue;
      try {
        const j = JSON.parse(payload);
        text += j.choices?.[0]?.delta?.content ?? '';
      } catch { /* partial or keep-alive line */ }
    }
  }
  return text;
}

async function handle(job) {
  const started = Date.now();
  log(`job ${job.id}: "${job.material_title}"${job.truncated ? ' (material shortened)' : ''}`);
  let reply;
  try {
    reply = await runModel(job.request);
  } catch (err) {
    const msg = err.name === 'TimeoutError' ? 'The AI took too long. Try fewer questions.'
      : err.cause?.code === 'ECONNREFUSED' ? 'Ollama is not running on the Mac mini.'
      : `AI model error: ${err.message}`;
    log(`job ${job.id} failed: ${msg}`);
    await manual('fail', job.id, { error: msg }).catch((e) => log('could not report failure:', e.message));
    return;
  }
  const secs = Math.round((Date.now() - started) / 1000);
  try {
    const res = await manual('complete', job.id, { reply });
    if (res.chat_id) {
      log(`job ${job.id} done in ${secs}s: chatbot answer ${res.chat_id}`);
    } else if (res.update_id) {
      log(`job ${job.id} done in ${secs}s: content update ${res.update_id} is ready for review`);
    } else if (res.quiz_id) {
      log(`job ${job.id} done in ${secs}s: quiz ${res.quiz_id}, ${res.question_count} questions${res.skipped ? `, ${res.skipped} skipped` : ''}`);
    } else {
      log(`job ${job.id}: no usable questions after ${secs}s; job is now ${res.status}`);
    }
  } catch (err) {
    log(`job ${job.id}: ${err.message}`);
  }
}

log(`quiz worker started: ${MANUAL_URL}, model at ${OLLAMA_URL}, polling every ${POLL_MS / 1000}s`);
let errors = 0;
while (!stopping) {
  try {
    const { job } = await manual('claim');
    errors = 0;
    if (job) { await handle(job); continue; } // look for the next job right away
  } catch (err) {
    errors++;
    if (errors === 1 || errors % 20 === 0) log('cannot reach the manual:', err.message);
  }
  await sleep(errors ? Math.min(POLL_MS * 2 ** Math.min(errors, 4), 5 * 60_000) : POLL_MS);
}
log('quiz worker stopped');
