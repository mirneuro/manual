// Content updates: reading and saving index.html, and finding its departments (tab panels) and their cards
// (top-level .acc boxes), so one card can be sent to the AI and later replaced in the file. Works on the source
// text: everything outside the card stays byte-for-byte the same. (Files starting with "_" are not routes on Vercel.)

import crypto from 'node:crypto';
import fs from 'node:fs';
import { undashHtml, undashText } from './_undash.js';

// Admin and tool tabs: not offered for content updates.
export const SKIP_PANELS = new Set(['quiz', 'myresults', 'results', 'quizbuilder', 'users', 'contentupd']);

// ── Where index.html is read from and written to ──────────────────────────────
// Live: the GitHub repository (GITHUB_TOKEN with write access to its contents; GITHUB_REPO, default
// mirneuro/manual; GITHUB_BRANCH, default main). A commit there makes Vercel publish the new page.
// Local development: CONTENT_LOCAL_FILE (set by dev/server.mjs): the index.html on this computer.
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
export function divs(html) {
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

export const attr = (tag, name) => (new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(tag) || [])[1] || '';
export const hasClass = (tag, c) => attr(tag, 'class').split(/\s+/).includes(c);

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
  // only the manual's own building blocks (see STYLE_GUIDE), so new parts look like the rest of the manual
  const had = classesOf(oldHtml);
  const unknown = [...classesOf(s)].filter((c) => !DESIGN_CLASSES.has(c) && !had.has(c));
  if (unknown.length) problems.push(`The new version uses design classes the manual does not have (${unknown.slice(0, 5).join(', ')}).`);
  if (/<pre\b/i.test(s) && !/<pre\b/i.test(oldHtml)) problems.push('The new version uses <pre>; sample notes go in a <div class="tpl"> box.');
  return problems;
}

function classesOf(html) {
  const out = new Set();
  for (const m of String(html).matchAll(/\sclass\s*=\s*"([^"]*)"/gi)) for (const c of m[1].split(/\s+/)) if (c) out.add(c);
  return out;
}

// The classes of the manual's card design (index.html's CSS) that the AI may use.
const DESIGN_CLASSES = new Set([
  'acc', 'ah', 'at', 'si', 'ib', 'ig', 'io', 'ir', 'ip', 'it', 'iy', 'chev', 'ab', 'open', 'badge', 'bc', 'bw', 'bi',
  'sub', 'sub-title', 'cl', 'st', 'al', 'al-icon', 'ai', 'aw', 'ac', 'as', 'tpl', 'two', 'three', 'ic', 'prob', 'exp', 'tp',
  'div', 'tbl-wrap', 'tbl',
]);

/** How to build a card the way the rest of the manual is built (given to the AI with every card it writes). */
export const STYLE_GUIDE = [
  'HTML building blocks of this manual. Use ONLY these classes. No other class names, no <pre>, no <h1> to <h4>.',
  'Never use long dashes (— or a spaced –) as punctuation: write a colon, a comma or a full stop instead. Ranges like 2–6 are fine.',
  '- Card: <div class="acc"> + header <div class="ah" onclick="tog(this)"><div class="at"><div class="si ib">(one emoji)</div>(title)</div><span class="chev">▼</span></div> + body <div class="ab"> … </div> + </div>.',
  '  Icon box colours: si ib (blue), ig (green), io (orange), ir (red), ip (purple), it (teal), iy (yellow). Optional badge after the title: <span class="badge bc">Critical</span> (bw = Important, bi = Info).',
  '- Section inside a card: <div class="sub"><div class="sub-title">Section title</div> … </div>',
  '- Bullet list: <ul class="cl"><li>…</li></ul>',
  '- Numbered steps: <ol class="st"><li><strong>Open the correct portal</strong>: short text</li></ol>. The numbers are drawn automatically: never write "Step 1" yourself.',
  '  A step with details: <li><strong>Check coverage</strong><ul class="cl"><li>detail</li><li>detail</li></ul></li>',
  '- Boxes side by side: <div class="two"><div class="ic"><h5>Box title</h5><ul class="cl"><li>…</li></ul></div><div class="ic">…</div></div> (class="three" for three boxes).',
  '- Notes: <div class="al ai"><span class="al-icon">ℹ️</span><span>information</span></div>; al aw = warning (⚠️), al ac = critical or not allowed (🚫), al as = done right / allowed (✅).',
  '- Callouts: <div class="prob"><strong>Problem</strong>text</div>, <div class="exp"><strong>Why it matters</strong>text</div>, <div class="tp"><strong>Tip</strong>text</div>.',
  '- Table: <div class="tbl-wrap"><table class="tbl"><thead><tr><th>…</th></tr></thead><tbody><tr><td>…</td></tr></tbody></table></div>',
  '- Sample note or text to copy: <div class="tpl"><strong>Sample note</strong>first line<br>second line</div>',
  '- Use <strong> for key words. Avoid inline style="". Keep sentences short and clear, written for staff.',
].join('\n');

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

/** Puts the admin's own title into a card the AI wrote (the text after the icon in the card's header). */
export function setCardTitle(cardHtml, title) {
  const t = String(title || '').trim();
  if (!t) return cardHtml;
  return String(cardHtml).replace(
    /(<div class="at"[^>]*>\s*(?:<div class="si[^"]*"[^>]*>[^<]*<\/div>)?)([\s\S]*?)(<\/div>)/i,
    (m, a, _b, c) => a + esc(t) + c
  );
}

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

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

/** A card from anywhere in the manual to copy the look of (for a new department). */
export function exampleAnyCard(html) {
  let best = null;
  for (const d of listSections(html)) {
    for (const c of d.cards) {
      if (c.chars < 1500 || c.chars > 9000) continue;
      if (!best || Math.abs(c.chars - 4000) < Math.abs(best.chars - 4000)) best = { panel: d.panel, ...c };
    }
  }
  return best ? findSection(html, best.panel, best.index).html : '';
}

/** "- Title" for every department, so the AI does not make one that already exists. */
export function departmentList(html) {
  return listSections(html).map((d) => '- ' + d.title).join('\n');
}

// ── A new department: the AI writes its details and cards; the page parts around them are built here ──
export const MAX_DEPT_CARDS = 6;
const SECTIONS = { departments: 'Resources &amp; Tools', resources: 'Quizzes' }; // the sidebar heading it goes above
const RESERVED = new Set(['ov', ...SKIP_PANELS]);

function firstIcon(text) {
  const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
  for (const { segment } of seg.segment(String(text || '').trim())) {
    if (/^[\p{Extended_Pictographic}\p{Emoji_Presentation}]/u.test(segment) && !/[\w<>&"'\s]/.test(segment)) return segment;
    break;
  }
  return '📘';
}

/** The overview tile's line: whole topics ("A · B · C") that fit in 90 characters, never cut in the middle. */
function topics(text) {
  let out = '';
  for (const t of String(text || '').split(/\s*[·•|]\s*/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
    const next = out ? `${out} · ${t}` : t;
    if (next.length > 90) break;
    out = next;
  }
  return out || String(text || '').replace(/\s+/g, ' ').trim().slice(0, 90);
}

/** The department's details, cleaned: { name, icon, heading, summary, tags: [], overview, section }. */
export function cleanDeptMeta(m, fixedName) {
  const line = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const name = line(fixedName, 40) || line(m?.name, 40) || 'New Department';
  let heading = line(m?.heading, 120) || name;
  if (fixedName && !heading.toLowerCase().startsWith(name.toLowerCase())) {
    // the admin's name, with the AI's description of the page (the part after its dash), if any
    const about = line(m?.heading, 120).split(/\s[—–-]\s|:\s/).slice(1).join(': ');
    heading = about ? `${name}: ${about}`.slice(0, 120) : name;
  }
  const tags = (Array.isArray(m?.tags) ? m.tags : String(m?.tags || '').split(/[|,]/)).map((t) => line(t, 30)).filter(Boolean).slice(0, 6);
  return {
    name,
    icon: firstIcon(m?.icon),
    heading,
    summary: line(m?.summary, 400),
    tags,
    overview: topics(m?.overview) || tags.slice(0, 3).join(' · '),
    section: m?.section === 'resources' ? 'resources' : 'departments',
  };
}

/** The department header (same layout as the other departments). */
export function deptHeader(meta) {
  return [
    '<div class="dept-hdr">',
    `    <h2>${esc(meta.icon)} ${esc(meta.heading)}</h2>`,
    meta.summary ? `    <p>${esc(meta.summary)}</p>` : '',
    meta.tags.length ? `    <div class="tags">${meta.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : '',
    '  </div>',
  ].filter(Boolean).join('\n');
}

/** The cards of the department's page (its top-level boxes after the header). */
function topBoxes(html) {
  const s = String(html).trim();
  return divs(s).filter((d) => d.depth === 0 && d.end > 0).map((d) => s.slice(d.start, d.end));
}

/** Checks a new department (header + cards). Returns a list of problems (empty = fine). */
export function checkNewDept(pageHtml, meta) {
  const boxes = topBoxes(pageHtml);
  if (!boxes.length || boxes[0] !== deptHeader(meta)) return ['The department’s header is not in the expected form.'];
  const cards = boxes.slice(1);
  if (!cards.length) return ['The AI did not write any cards for the new department.'];
  if (cards.length > MAX_DEPT_CARDS) return [`The new department has too many cards (${cards.length}).`];
  for (const c of cards) {
    const p = checkNewCard(c);
    if (p.length) return [`“${cardTitle(c)}”: ${p[0]}`];
  }
  // nothing but those boxes (and spaces) on the page
  let rest = String(pageHtml).trim();
  for (const b of boxes) rest = rest.replace(b, '');
  if (rest.trim()) return ['The new department contains text outside its cards.'];
  return [];
}

/** The page's header and cards together (what is saved and shown in the review). */
export function deptPage(meta, cards) {
  return [deptHeader(meta), ...cards.map((c) => String(c).trim())].join('\n\n  ');
}

/** A free key for the department's page (used in its id and its sidebar button): letters, digits and "-". */
export function newDeptKey(html, name) {
  const base = String(name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '') || 'dept';
  for (let i = 1; ; i++) {
    const key = i === 1 ? base : `${base}-${i}`;
    if (!RESERVED.has(key) && !html.includes(`id="panel-${key}"`) && !html.includes(`'${key}'`)) return key;
  }
}

/**
 * The three places a new department is added: its sidebar button, its overview tile and its page.
 * Returns [{ start, end, html }] (insertions), or { error } if the page's layout is not as expected.
 */
export function newDeptEdits(html, meta, pageHtml, key) {
  const lineStart = (i) => html.lastIndexOf('\n', i) + 1;
  const navAt = html.indexOf(`<div class="nav-sec">${SECTIONS[meta.section]}</div>`);
  const tileAt = html.indexOf(`<div class="ovc" onclick="swId('quiz')">`);
  let pageAt = html.indexOf('<!-- ===== QUIZ CENTER ===== -->');
  if (pageAt < 0) pageAt = html.indexOf('<div id="panel-quiz" class="tab-panel">');
  if (navAt < 0 || tileAt < 0 || pageAt < 0) return { error: 'The manual’s layout has changed, so the new department could not be placed. Please ask for help.' };
  const label = `${esc(meta.icon)} ${esc(meta.name)}`;
  const nav = `  <button class="tb" onclick="sw('${key}',this)">${label}</button>\n`;
  const tile = `    <div class="ovc" onclick="swId('${key}')"><div class="oi">${esc(meta.icon)}</div><div class="ot">${esc(meta.name)}</div><div class="os">${esc(meta.overview)}</div></div>\n`;
  const title = meta.name.toUpperCase().replace(/-{2,}/g, '-').replace(/[<>]/g, '');
  const page = `<!-- ===== ${title} (added through Content Updates) ===== -->\n<div id="panel-${key}" class="tab-panel">\n  ${pageHtml.trim()}\n</div>\n\n`;
  return [
    { start: lineStart(navAt), end: lineStart(navAt), html: nav },
    { start: lineStart(tileAt), end: lineStart(tileAt), html: tile },
    { start: pageAt, end: pageAt, html: page },
  ];
}

export function buildNewDeptMessages(u) {
  const system = [
    'You create a NEW department (a new page) for the staff training manual of a neurology medical practice.',
    'You get the departments that already exist, an EXAMPLE card from the manual, and NEW INFORMATION from a manager.',
    'Organize the new information into a professional department page, like the rest of the manual.',
    'Rules:',
    `- Split the information into 2 to ${MAX_DEPT_CARDS - 1} cards, one topic per card (for example: overview / contacts, workflow steps, rules, forms, FAQs). Fewer cards if there is little information.`,
    '- Build each card like the example card and with the building blocks below: pick the block that fits each piece of information (steps → numbered steps, comparisons → table, warnings → notes, sample text → sample note). Give each card a fitting icon and icon colour.',
    '- Use only facts from the new information. Do not invent anything.',
    '- No onclick other than the header\'s tog(this): no checklists with tick boxes, no scripts, styles, iframes, forms or javascript: links. No id attributes.',
    '- Never write patient names or any other patient information.',
    '- Do not create a department that already exists.',
    '',
    STYLE_GUIDE,
    '',
    'Reply in exactly this form, with nothing before or after it:',
    '<department>',
    'name: (short department name, 1-4 words, for the sidebar)',
    'icon: (one emoji)',
    'heading: (the page title: the name, an em dash, and a few words on what it covers)',
    'summary: (one or two sentences: what staff find on this page)',
    'tags: (3 to 6 short keywords, separated by |)',
    'overview: (3 short topics separated by " · ", for the tile on the overview page)',
    'section: (departments, for a team or area of work; or resources, for a tool, vendor, program or reference)',
    '</department>',
    '<cards>',
    '(the cards, one after the other)',
    '</cards>',
    '<changes>',
    '- one short line per card: what it covers',
    '</changes>',
  ].join('\n');
  const user = [
    u.title_fixed ? `Department name (chosen by the admin, use exactly this): ${u.department}` : 'Department name: choose a fitting one.',
    '',
    '<existing_departments>',
    u.scan || '(none)',
    '</existing_departments>',
    '',
    '<example_card>',
    u.example_html,
    '</example_card>',
    '',
    '<new_information>',
    u.info,
    '</new_information>',
  ].join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** { meta, cards: [html], changes } from the model's reply, or null. */
export function parseDeptReply(text) {
  const s = String(text || '').replace(/```(?:html)?/gi, '');
  const d = /<department>\s*([\s\S]*?)\s*<\/department>/i.exec(s);
  const c = /<cards>\s*([\s\S]*?)\s*<\/cards>/i.exec(s);
  if (!d || !c) return null;
  const meta = {};
  for (const l of d[1].split('\n')) {
    const m = /^\s*[-*]?\s*(name|icon|heading|summary|tags|overview|section)\s*:\s*(.*)$/i.exec(l);
    if (m) meta[m[1].toLowerCase()] = undashText(m[2].trim(), { title: !/^summary$/i.test(m[1]) });
  }
  meta.section = String(meta.section || '').toLowerCase().includes('resource') ? 'resources' : 'departments';
  const cards = topBoxes(undashHtml(c[1]));
  const ch = /<changes>\s*([\s\S]*?)\s*<\/changes>/i.exec(s);
  const changes = ch ? ch[1].split('\n').map((l) => undashText(l.replace(/^\s*[-*•]\s*/, '').trim())).filter(Boolean).join('\n') : '';
  return { meta, cards, changes: changes.slice(0, 4000) };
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
  const label = String(title).replace(/-{2,}/g, '-').replace(/[<>]/g, '').toUpperCase().slice(0, 120);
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
    '- When you add something new, build it like the rest of the card, using these building blocks of the manual:',
    STYLE_GUIDE,
    '',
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
  const changes = ch ? ch[1].split('\n').map((l) => undashText(l.replace(/^\s*[-*•]\s*/, '').trim())).filter(Boolean).join('\n') : '';
  return { html: undashHtml(card[2].trim()), changes: changes.slice(0, 4000) };
}

export function buildNewCardMessages(u) {
  const system = [
    'You write one NEW card for the staff training manual of a neurology medical practice. A card is HTML.',
    'You get an EXAMPLE card of the same department, the titles of the cards that already exist, and NEW INFORMATION from a manager.',
    'Write a new card that teaches the new information clearly to the staff.',
    'Rules:',
    '- Build it like the example card and with the building blocks below: pick the block that fits each piece of information (steps → numbered steps, comparisons → table, warnings → notes, sample text → sample note).',
    '- Give it a short, clear title that is not the same as an existing card.',
    '- Use only facts from the new information. Do not invent anything. Keep the staff\'s wording where it is clear.',
    '- No onclick other than the header\'s tog(this): no checklists with tick boxes, no scripts, styles, iframes, forms or javascript: links. No id attributes.',
    '- Never write patient names or any other patient information into the card.',
    '',
    STYLE_GUIDE,
    '',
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
    u.title_fixed ? `Title (chosen by the admin, use exactly this): ${u.card_title}`
      : u.card_title && u.card_title !== 'New card' ? `Suggested title: ${u.card_title}` : '',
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
    cards.push({ index, why: undashText(String(c.why || '').replace(/\s+/g, ' ').trim()).slice(0, 300) });
    if (cards.length >= MAX_ROUTE_CARDS) break;
  }
  const newCards = [];
  for (const c of Array.isArray(obj.new_cards) ? obj.new_cards : []) {
    const title = undashText(String(c?.title || '').replace(/\s+/g, ' ').trim(), { title: true }).slice(0, 120);
    if (!title) continue;
    const after = c.after === null || c.after === undefined || c.after === '' ? null : Number(c.after);
    newCards.push({
      title,
      after: Number.isInteger(after) && after >= 0 ? after : null,
      why: undashText(String(c.why || '').replace(/\s+/g, ' ').trim()).slice(0, 300),
    });
    if (newCards.length >= MAX_NEW_CARDS) break;
  }
  return { cards, newCards, note: String(obj.note || '').replace(/\s+/g, ' ').trim().slice(0, 500) };
}

/** True if the AI's card says the same as the old one (only spacing differs). */
export function sameText(oldHtml, newHtml) {
  return String(oldHtml).replace(/\s+/g, ' ').trim() === String(newHtml).replace(/\s+/g, ' ').trim();
}
