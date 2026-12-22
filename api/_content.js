// Content updates: reading and saving index.html, and finding its departments (tab panels) and their cards
// (top-level .acc boxes), so one card can be sent to the AI and later replaced in the file. Works on the source
// text: everything outside the card stays byte-for-byte the same. (Files starting with "_" are not routes on Vercel.)

import crypto from 'node:crypto';
import fs from 'node:fs';

// Admin and tool tabs: not offered for content updates.
const SKIP_PANELS = new Set(['quiz', 'myresults', 'results', 'quizbuilder', 'users', 'contentupd']);

// ── Where index.html is read from and written to ──────────────────────────────
// Live: the GitHub repository (GITHUB_TOKEN with write access to its contents; GITHUB_REPO, default
// mirneuro/manual; GITHUB_BRANCH, default main). A commit there makes Vercel publish the new page.
// Local development: CONTENT_LOCAL_FILE (set by dev/server.mjs) — the index.html on this computer.
// Optional: CONTENT_AUTHOR_NAME / CONTENT_AUTHOR_EMAIL for the commit, CONTENT_COMMIT_TRAILER appended to its message.

function github() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return null;
  return { token, repo: process.env.GITHUB_REPO || 'mirneuro/manual', branch: process.env.GITHUB_BRANCH || 'main' };
}

export function sourceMode() {
  if (process.env.CONTENT_LOCAL_FILE) return 'local';
  return github() ? 'github' : null;
}

async function gh(cfg, path, { method = 'GET', body, raw = false } = {}) {
  const r = await fetch(`https://api.github.com/repos/${cfg.repo}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'mir-neurology-manual',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    const text = await r.text().catch(() => '');
    const err = new Error(`GitHub ${method} ${path.split('?')[0]} → ${r.status} ${text.slice(0, 200)}`);
    err.status = r.status;
    throw err;
  }
  return raw ? r.text() : r.json();
}

/** The current index.html: { html, base } (base = the commit it came from, for the conflict check on write). */
export async function readSource() {
  if (process.env.CONTENT_LOCAL_FILE) return { html: fs.readFileSync(process.env.CONTENT_LOCAL_FILE, 'utf8'), base: null };
  const cfg = github();
  if (!cfg) throw new Error('Content updates are not set up (GITHUB_TOKEN is missing).');
  const ref = await gh(cfg, `/git/ref/heads/${encodeURIComponent(cfg.branch)}`);
  const base = ref.object.sha;
  const html = await gh(cfg, `/contents/index.html?ref=${base}`, { raw: true });
  return { html, base };
}

/**
 * Saves the new index.html as one commit on top of `base`. Fails with err.conflict if the branch moved on
 * in the meantime (the caller reads again and retries). Returns { commit, url }.
 */
export async function writeSource(html, base, message) {
  if (process.env.CONTENT_LOCAL_FILE) {
    fs.writeFileSync(process.env.CONTENT_LOCAL_FILE, html);
    return { commit: 'local', url: '' };
  }
  const cfg = github();
  const parent = await gh(cfg, `/git/commits/${base}`);
  const blob = await gh(cfg, '/git/blobs', { method: 'POST', body: { content: html, encoding: 'utf-8' } });
  const tree = await gh(cfg, '/git/trees', {
    method: 'POST', body: { base_tree: parent.tree.sha, tree: [{ path: 'index.html', mode: '100644', type: 'blob', sha: blob.sha }] },
  });
  const who = process.env.CONTENT_AUTHOR_NAME && process.env.CONTENT_AUTHOR_EMAIL
    ? { name: process.env.CONTENT_AUTHOR_NAME, email: process.env.CONTENT_AUTHOR_EMAIL } : undefined;
  const trailer = process.env.CONTENT_COMMIT_TRAILER ? '\n\n' + process.env.CONTENT_COMMIT_TRAILER.replace(/\\n/g, '\n') : '';
  const commit = await gh(cfg, '/git/commits', {
    method: 'POST', body: { message: message + trailer, tree: tree.sha, parents: [base], ...(who ? { author: who, committer: who } : {}) },
  });
  try {
    await gh(cfg, `/git/refs/heads/${encodeURIComponent(cfg.branch)}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
  } catch (err) {
    if (err.status === 422 || err.status === 409) err.conflict = true; // someone else committed first
    throw err;
  }
  return { commit: commit.sha, url: `https://github.com/${cfg.repo}/commit/${commit.sha}` };
}

// <div> open/close tags, skipping comments, scripts and styles (their text may contain "<div").
const TAG_RE = /<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<div\b[^>]*>|<\/div\s*>/gi;

export function sha(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

function plain(html) {
  return String(html)
    .replace(/<span class="badge[^"]*"[^>]*>[\s\S]*?<\/span>/gi, ' ')
    .replace(/<span class="chev"[^>]*>[\s\S]*?<\/span>/gi, ' ')
    .replace(/<div class="si[^"]*"[^>]*>[\s\S]*?<\/div>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

/** Every <div> in the file with its start, end (after its closing tag) and opening tag, in document order. */
function divs(html) {
  const out = [];
  const stack = [];
  TAG_RE.lastIndex = 0;
  let m;
  while ((m = TAG_RE.exec(html))) {
    const t = m[0];
    if (t.startsWith('<!--') || /^<s(cript|tyle)/i.test(t)) continue;
    if (t[1] === '/') {
      const d = stack.pop();
      if (d) d.end = m.index + t.length;
    } else {
      const d = { start: m.index, open: t, depth: stack.length, end: -1, parent: stack[stack.length - 1] || null };
      out.push(d);
      stack.push(d);
    }
  }
  return out;
}

const attr = (tag, name) => (new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(tag) || [])[1] || '';
const hasClass = (tag, c) => attr(tag, 'class').split(/\s+/).includes(c);

/**
 * Departments and their cards: [{ panel, title, cards: [{ index, title, chars }] }].
 * index = position of the card among the panel's top-level cards (0, 1, 2, …).
 */
export function listSections(html) {
  const all = divs(html);
  const panels = [];
  for (const p of all) {
    const id = attr(p.open, 'id');
    if (!id.startsWith('panel-') || !hasClass(p.open, 'tab-panel') || p.end < 0) continue;
    const key = id.slice('panel-'.length);
    if (SKIP_PANELS.has(key)) continue;
    const cards = all.filter((d) => d.parent === p && hasClass(d.open, 'acc') && d.end > 0);
    if (!cards.length) continue;
    const body = html.slice(p.start, p.end);
    const h2 = /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(body);
    panels.push({
      panel: key,
      title: h2 ? plain(h2[1]) : key,
      cards: cards.map((c, index) => ({ index, title: cardTitle(html.slice(c.start, c.end)), chars: c.end - c.start })),
    });
  }
  return panels;
}

export function cardTitle(cardHtml) {
  const at = /<div class="at"[^>]*>([\s\S]*?)<\/div>\s*<span class="chev"/i.exec(cardHtml) ||
             /<div class="at"[^>]*>([\s\S]*?)<\/div>/i.exec(cardHtml);
  return at ? plain(at[1]) : '(untitled card)';
}

/** One card: { start, end, html, title } or null if the panel or card is not there. */
export function findSection(html, panel, index) {
  const all = divs(html);
  const p = all.find((d) => attr(d.open, 'id') === 'panel-' + panel && hasClass(d.open, 'tab-panel'));
  if (!p || SKIP_PANELS.has(panel)) return null;
  const c = all.filter((d) => d.parent === p && hasClass(d.open, 'acc') && d.end > 0)[index];
  if (!c) return null;
  const cardHtml = html.slice(c.start, c.end);
  return { start: c.start, end: c.end, html: cardHtml, title: cardTitle(cardHtml) };
}

/**
 * Checks the AI's version of a card. Returns a list of problems (empty = fine).
 * - one complete card: starts with <div class="acc…>, and its <div> tags balance
 * - nothing that runs code unless it was already in the card: <script>, <iframe>, on…="…" handlers, javascript: links
 */
export function checkSection(oldHtml, newHtml) {
  const problems = [];
  const s = String(newHtml).trim();
  if (!/^<div class="acc[\s"]/.test(s)) problems.push('The AI did not return the card in the expected form.');
  const tops = divs(s).filter((d) => d.depth === 0);
  if (tops.length !== 1 || tops[0].end !== s.length) problems.push('The card’s HTML is not complete (its boxes do not close properly).');
  if (/<\s*(script|iframe|object|embed|form|link|meta|base)\b/i.test(s.replace(/<style\b[\s\S]*?<\/style\s*>/gi, ''))) {
    problems.push('The new version contains code or embedded pages, which are not allowed.');
  }
  const oldHandlers = new Set(String(oldHtml).match(/\son[a-z]+\s*=\s*"[^"]*"/gi) || []);
  for (const h of s.match(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi) || []) {
    if (!oldHandlers.has(h)) { problems.push('The new version adds a click action or script that was not in the card.'); break; }
  }
  if (/javascript\s*:/i.test(s) && !/javascript\s*:/i.test(oldHtml)) problems.push('The new version contains a javascript: link.');
  if (/<style\b/i.test(s) && !/<style\b/i.test(oldHtml)) problems.push('The new version adds styles that were not in the card.');
  return problems;
}

// A new card may only use the click action every card header has (open / close the card).
const NEW_CARD_ACTIONS = '<div class="ah" onclick="tog(this)">';
export const MAX_NEW_CARD_CHARS = 24_000;

/** Checks a NEW card written by the AI. Returns a list of problems (empty = fine). */
export function checkNewCard(newHtml) {
  const problems = checkSection(NEW_CARD_ACTIONS, newHtml);
  const s = String(newHtml).trim();
  if (!problems.length && !/<div class="ah[\s"][^>]*>/.test(s)) problems.push('The new card has no header.');
  if (!problems.length && cardTitle(s) === '(untitled card)') problems.push('The new card has no title.');
  if (s.length > MAX_NEW_CARD_CHARS) problems.push('The new card is too long.');
  return problems;
}

/** "[card N] Title" for every card of a department (so the AI does not repeat a card that already exists). */
export function cardList(html, panel) {
  const dept = listSections(html).find((p) => p.panel === panel);
  return dept ? dept.cards.map((c) => `[card ${c.index}] ${c.title}`).join('\n') : '';
}

/** A card of the department for the AI to copy the look of: a mid-sized one (whole, not shortened). */
export function exampleCard(html, panel) {
  const dept = listSections(html).find((p) => p.panel === panel);
  if (!dept || !dept.cards.length) return '';
  const fits = dept.cards.filter((c) => c.chars >= 1500 && c.chars <= 9000);
  const pick = fits.length
    ? fits.reduce((a, b) => (Math.abs(b.chars - 4000) < Math.abs(a.chars - 4000) ? b : a))
    : dept.cards.reduce((a, b) => (b.chars < a.chars ? b : a));
  return findSection(html, panel, pick.index).html;
}

/** Where a new card goes: after card `after` (or after the department's last card when null). { at, anchor } or null. */
export function newCardSpot(html, panel, after) {
  const dept = listSections(html).find((p) => p.panel === panel);
  if (!dept || !dept.cards.length) return null;
  const index = after === null || after === undefined ? dept.cards.length - 1 : after;
  const anchor = findSection(html, panel, index);
  return anchor ? { at: anchor.end, anchor } : null;
}

/** The text put into index.html for a new card: a comment line (like the file's other cards) and the card. */
export function newCardText(title, cardHtml) {
  const label = String(title).replace(/-{2,}/g, '—').replace(/[<>]/g, '').toUpperCase().slice(0, 120);
  return `\n\n  <!-- ${label} (added through Content Updates) -->\n  ${String(cardHtml).trim()}`;
}

// ── The AI's part (run by the Mac mini worker through api/ai-quiz.js) ─────────
export const MAX_CARD_CHARS = 32_000; // the model has to write the whole card back
export const MAX_INFO_CHARS = 20_000;

export function buildContentMessages(u) {
  const system = [
    'You update one card of the staff training manual of a neurology medical practice. The card is HTML.',
    'You get the CURRENT card and NEW INFORMATION from a manager. Return the complete updated card.',
    'Rules:',
    '- Keep everything the new information does not change exactly as it is: the same text, tags, classes, attributes and order.',
    '- Add new facts where they belong, using the HTML patterns the card already uses (for example a new <li> in the matching list, or a new table row).',
    '- Change the facts the new information updates (numbers, names, phone numbers, steps, rules, dates).',
    '- Remove something only if the new information clearly says it no longer applies.',
    '- Use only facts from the new information. Do not invent anything.',
    '- Do not add scripts, styles, onclick or other event attributes, iframes, forms or javascript: links.',
    '- Never write patient names or any other patient information into the card.',
    'Reply in exactly this form, with nothing before or after it:',
    '<updated_card>',
    '(the complete card HTML, starting with <div class="acc")',
    '</updated_card>',
    '<changes>',
    '- one short line per change you made (or "- No changes needed" if the new information is already in the card)',
    '</changes>',
  ].join('\n');
  const user = [
    `Department: ${u.department}`,
    `Card: ${u.card_title}`,
    '',
    '<current_card>',
    u.old_html,
    '</current_card>',
    '',
    '<new_information>',
    u.info,
    '</new_information>',
  ].join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** { html, changes } from the model's reply, or null if the card is missing. */
export function parseContentReply(text) {
  const s = String(text || '').replace(/```(?:html)?/gi, '');
  const card = /<(updated_card|new_card)>\s*([\s\S]*?)\s*<\/\1>/i.exec(s);
  if (!card) return null;
  const ch = /<changes>\s*([\s\S]*?)\s*<\/changes>/i.exec(s);
  const changes = ch ? ch[1].split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean).join('\n') : '';
  return { html: card[2].trim(), changes: changes.slice(0, 4000) };
}

export function buildNewCardMessages(u) {
  const system = [
    'You write one NEW card for the staff training manual of a neurology medical practice. A card is HTML.',
    'You get an EXAMPLE card of the same department, the titles of the cards that already exist, and NEW INFORMATION from a manager.',
    'Write a new card that teaches the new information clearly to the staff.',
    'Rules:',
    '- Build it exactly like the example: the same outer structure, the same classes and the same kinds of boxes, lists, tables and notes.',
    '- The card starts with <div class="acc"> and its header is <div class="ah" onclick="tog(this)"><div class="at"><div class="si ib">(one emoji)</div>(short title)</div><span class="chev">▼</span></div>, followed by <div class="ab"> with the content.',
    '- Give it a short, clear title that is not the same as an existing card.',
    '- Use only facts from the new information. Do not invent anything. Keep the staff\'s wording where it is clear.',
    '- No onclick other than the header\'s tog(this): no checklists with tick boxes, no scripts, styles, iframes, forms or javascript: links. Inline style="" is fine.',
    '- No id attributes.',
    '- Never write patient names or any other patient information into the card.',
    'Reply in exactly this form, with nothing before or after it:',
    '<new_card>',
    '(the complete card HTML, starting with <div class="acc">)',
    '</new_card>',
    '<changes>',
    '- one short line per thing the new card covers',
    '</changes>',
  ].join('\n');
  const titles = [...String(u.scan || '').matchAll(/^\[card \d+\] (.*)$/gm)].map((m) => '- ' + m[1]).join('\n');
  const user = [
    `Department: ${u.department}`,
    u.card_title && u.card_title !== 'New card' ? `Suggested title: ${u.card_title}` : '',
    u.note ? `Why a new card: ${u.note}` : '',
    '',
    '<existing_cards>',
    titles || '(none)',
    '</existing_cards>',
    '',
    '<example_card>',
    u.example_html,
    '</example_card>',
    '',
    '<new_information>',
    u.info,
    '</new_information>',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

// ── When no card was chosen: the AI first decides which cards the new information belongs in ──
export const MAX_ROUTE_CARDS = 4;
export const MAX_NEW_CARDS = 2;

/** Plain text of every card of a department, shortened evenly to fit `budget` characters. */
export function departmentScan(html, panel, budget) {
  const dept = listSections(html).find((p) => p.panel === panel);
  if (!dept) return null;
  const cards = dept.cards.map((c) => ({ index: c.index, title: c.title, chars: c.chars, text: plain(findSection(html, panel, c.index).html) }));
  // fair share: short cards keep all their text, long ones share what is left
  let left = budget - cards.reduce((n, c) => n + c.title.length + 20, 0);
  const byLen = [...cards].sort((a, b) => a.text.length - b.text.length);
  byLen.forEach((c, i) => {
    const share = Math.max(200, Math.floor(left / (byLen.length - i)));
    if (c.text.length > share) c.text = c.text.slice(0, share) + ' …';
    left -= c.text.length;
  });
  const text = cards.map((c) => `[card ${c.index}] ${c.title}\n${c.text}`).join('\n\n');
  return { title: dept.title, text, cards: cards.map((c) => ({ index: c.index, title: c.title, chars: c.chars })) };
}

export function buildRouteMessages(u) {
  const system = [
    'You help keep the staff training manual of a neurology medical practice up to date.',
    'You get the cards of one department (number, title and text; long cards are shortened with "…") and NEW INFORMATION from a manager.',
    'Decide which cards must change so that the manual contains the new information, and whether a NEW card is needed.',
    'Rules:',
    '- Choose only cards whose content really has to change (a fact is new, different or no longer true).',
    '- If the manual already says everything in the new information, choose no cards and no new card.',
    '- If part of the information fits an existing card, put it there (in "cards").',
    '- If the information is a new topic that no existing card is about, propose a new card (in "new_cards") instead of forcing it into an unrelated card. Give it a short title and the number of the card it should come after (or null for the end of the department).',
    `- Choose at most ${MAX_ROUTE_CARDS} existing cards and at most ${MAX_NEW_CARDS} new cards.`,
    'Reply with JSON only, in this exact shape:',
    '{"cards":[{"card":3,"why":"one short sentence: what has to change in this card"}],"new_cards":[{"title":"Short title","after":5,"why":"one short sentence: why a new card"}],"note":"one short sentence for the manager"}',
  ].join('\n');
  const user = [
    `Department: ${u.department}`,
    '',
    '<cards>',
    u.scan,
    '</cards>',
    '',
    '<new_information>',
    u.info,
    '</new_information>',
  ].join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** { cards: [{ index, why }], newCards: [{ title, after, why }], note } from the model's reply, or null. */
export function parseRouteReply(text) {
  const s = String(text || '').replace(/```(?:json)?/gi, '');
  let obj = null;
  try { obj = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); } catch { return null; }
  if (!obj || !Array.isArray(obj.cards)) return null;
  const seen = new Set();
  const cards = [];
  for (const c of obj.cards) {
    const index = Number(c?.card ?? c?.index);
    if (!Number.isInteger(index) || index < 0 || seen.has(index)) continue;
    seen.add(index);
    cards.push({ index, why: String(c.why || '').replace(/\s+/g, ' ').trim().slice(0, 300) });
    if (cards.length >= MAX_ROUTE_CARDS) break;
  }
  const newCards = [];
  for (const c of Array.isArray(obj.new_cards) ? obj.new_cards : []) {
    const title = String(c?.title || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!title) continue;
    const after = c.after === null || c.after === undefined || c.after === '' ? null : Number(c.after);
    newCards.push({
      title,
      after: Number.isInteger(after) && after >= 0 ? after : null,
      why: String(c.why || '').replace(/\s+/g, ' ').trim().slice(0, 300),
    });
    if (newCards.length >= MAX_NEW_CARDS) break;
  }
  return { cards, newCards, note: String(obj.note || '').replace(/\s+/g, ' ').trim().slice(0, 500) };
}

/** True if the AI's card says the same as the old one (only spacing differs). */
export function sameText(oldHtml, newHtml) {
  return String(oldHtml).replace(/\s+/g, ' ').trim() === String(newHtml).replace(/\s+/g, ' ').trim();
}
