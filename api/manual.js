// Read-only API: the manual's text for other programs. It always gives what is published on the site now.
// It never touches the database: no staff accounts, no quiz questions, no quiz results.
//
//   GET /api/manual                          the departments and the titles of their cards
//   GET /api/manual?department=fd            one department with the full text of all its cards
//   GET /api/manual?department=fd&card=3     one card (the numbers are in the list above)
//   GET /api/manual?search=cala fax number   the parts of the manual that match best (at most 8)
//   GET /api/manual?all=true                 the whole manual
//
// Send the key (the MANUAL_API_KEY environment variable) with every request, as the header
//   x-api-key: <key>      or      Authorization: Bearer <key>
// Never in the address: addresses end up in logs. Pages without a menu button are left out, as on the site.

import crypto from 'node:crypto';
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

    if (q.all === 'true') return res.status(200).json({ emergency_protocol: emergency, departments: pages.map(full) });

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
