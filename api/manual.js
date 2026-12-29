// Read-only API: the company's content for other programs (e.g. to train a local AI model). It always gives what
// is live now: the published manual (with every published content update), the quizzes and the training materials.
// Never in it: staff accounts, quiz results, chatbot questions, drafts and updates that are not published yet.
//
//   GET /api/manual                          the departments and the titles of their cards
//   GET /api/manual?department=fd            one department with the full text of all its cards
//   GET /api/manual?department=fd&card=3     one card (the numbers are in the list above)
//   GET /api/manual?search=cala fax number   the parts of the manual that match best (at most 8)
//   GET /api/manual?quizzes=true             all quizzes with their answers: built-in and published Quiz Builder ones
//   GET /api/manual?materials=true           the training materials admins uploaded (list, without the text)
//   GET /api/manual?material=5               one training material with its text
//   GET /api/manual?all=true                 everything: manual, quizzes and training materials
//
// A material that seems to hold patient information is listed without its text (see "left_out"). ?all=true also
// leaves out the text of materials that would make the answer too large; get those one by one.
//
// Send the key (the MANUAL_API_KEY environment variable) with every request, as the header
//   x-api-key: <key>      or      Authorization: Bearer <key>
// Never in the address: addresses end up in logs. Pages without a menu button are left out, as on the site.

import crypto from 'node:crypto';
import { pool, ensureSchema, findPhi } from './_lib.js';
import { BANKS } from './_banks.js';
import { manualHtml, readPages, emergencyText, searchManual } from './_manual-search.js';

const MIN_KEY = 24; // a shorter key could be guessed, so it is not accepted

function keyOk(req) {
  const key = process.env.MANUAL_API_KEY || '';
  const given = String(req.headers['x-api-key'] || (/^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '') || [])[1] || '');
  if (key.length < MIN_KEY || !given) return false;
  const hash = (s) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(hash(given), hash(key));
}

let cache = null; // { key, pages, visible, emergency }

async function manual() {
  const { key, html } = await manualHtml();
  if (!cache || cache.key !== key) {
    const visible = new Set([...html.matchAll(/<button\b[^>]*\bonclick="sw\('([\w-]+)'/g)].map((m) => m[1]));
    cache = { key, visible, pages: readPages(html).filter((p) => visible.has(p.panel)), emergency: emergencyText(html) };
  }
  return cache;
}

// Vercel refuses answers over 4.5 MB.
const MAX_BYTES = 4_000_000;

const question = (q) => ({ question: q.q, options: q.opts, answer: q.opts[q.ans], ...(q.exp ? { explanation: q.exp } : {}) });

async function quizzes() {
  await ensureSchema();
  const { rows } = await pool.query(
    `SELECT id, title, department, description, questions FROM quizzes
      WHERE status = 'published' AND jsonb_array_length(questions) > 0 ORDER BY id`);
  return [
    ...Object.entries(BANKS).map(([key, b]) => ({ quiz: key, title: b.title, department: '', description: '', questions: b.questions.map(question) })),
    ...rows.map((q) => ({ quiz: `dbq${q.id}`, title: q.title, department: q.department, description: q.description, questions: q.questions.map(question) })),
  ];
}

/** Training materials with their text, or with left_out = why there is no text. */
async function materials(id = null) {
  await ensureSchema();
  const { rows } = await pool.query(
    `SELECT id, title, kind, department, file_name, content, updated_at FROM training_materials
      ${id ? 'WHERE id = $1' : ''} ORDER BY id`, id ? [id] : []);
  return rows.map(({ id: material, content, ...m }) => {
    const phi = findPhi(`${m.title}\n${content}`);
    const out = { material: Number(material), ...m, chars: content.length };
    return phi.length ? { ...out, left_out: `It may contain patient information (${phi.join(', ')}).` } : { ...out, text: content };
  });
}

const card = (c) => ({ card: c.index, title: c.title, text: c.text });
const full = (p) => ({ department: p.panel, name: p.dept, intro: p.text, cards: p.cards.map(card) });

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!keyOk(req)) return res.status(401).json({ error: 'A valid API key is required (x-api-key header).' });
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'This API is read only: use GET.' });
  }
  try {
    const { pages, visible, emergency } = await manual();
    const q = req.query || {};

    if (q.search !== undefined) {
      const search = String(q.search).trim().slice(0, 500);
      if (!search) return res.status(400).json({ error: 'search is empty.' });
      const found = await searchManual(search, '', visible);
      return res.status(200).json({
        search,
        results: found.map((s) => ({ department: s.panel, name: s.dept, card: s.card, title: s.title, text: s.text })),
      });
    }

    if (q.department !== undefined) {
      const p = pages.find((x) => x.panel === String(q.department));
      if (!p) return res.status(404).json({ error: 'Department not found. GET /api/manual lists them.' });
      if (q.card === undefined) return res.status(200).json(full(p));
      const c = /^\d+$/.test(String(q.card)) ? p.cards[Number(q.card)] : null;
      if (!c) return res.status(404).json({ error: `Card not found. This department has ${p.cards.length} cards, numbered from 0.` });
      return res.status(200).json({ department: p.panel, name: p.dept, ...card(c) });
    }

    if (q.quizzes === 'true') return res.status(200).json({ quizzes: await quizzes() });

    if (q.materials === 'true') {
      return res.status(200).json({ materials: (await materials()).map(({ text, ...m }) => m) });
    }

    if (q.material !== undefined) {
      const id = Number(q.material);
      const [m] = Number.isSafeInteger(id) && id > 0 ? await materials(id) : [];
      if (!m) return res.status(404).json({ error: 'Material not found. GET /api/manual?materials=true lists them.' });
      return res.status(200).json(m);
    }

    if (q.all === 'true') {
      const out = { emergency_protocol: emergency, departments: pages.map(full), quizzes: await quizzes(), materials: [] };
      let size = Buffer.byteLength(JSON.stringify(out));
      for (const { text, ...m } of await materials()) {
        const bytes = text === undefined ? 0 : Buffer.byteLength(JSON.stringify(text));
        const fits = size + bytes < MAX_BYTES;
        if (fits) size += bytes;
        if (text === undefined) out.materials.push(m);
        else out.materials.push(fits ? { ...m, text } : { ...m, left_out: `Too large for this answer: GET /api/manual?material=${m.material}` });
      }
      return res.status(200).json(out);
    }

    return res.status(200).json({
      departments: pages.map((p) => ({
        department: p.panel, name: p.dept, cards: p.cards.map((c) => ({ card: c.index, title: c.title })),
      })),
    });
  } catch (err) {
    console.error(req.method, 'manual API', err);
    return res.status(500).json({ error: 'Server error.' });
  }
}
