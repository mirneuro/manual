// The chatbot's search: the manual (index.html) cut into pieces (one per card, long cards in parts, plus each
// page's text outside its cards) and a keyword search (BM25) that finds the pieces a question is about. Only
// those pieces go to the AI, so it answers from the manual itself. (Files starting with "_" are not routes.)

import fs from 'node:fs';
import path from 'node:path';
import { readSource, divs, attr, hasClass, SKIP_PANELS, cardTitle } from './_content.js';
import { undashText } from './_undash.js';

const PIECE_CHARS = 2400; // a long card is cut into pieces of about this size
const CONTEXT_CHARS = 14_000; // how much of the manual goes to the AI with one question
const MAX_PIECES = 8;

// ── Reading the manual ──
// Live: the deployment's own index.html (vercel.json includes it in this function), so the chatbot always knows
// exactly what is published. If it is not there, the GitHub copy.
let cache = null; // { key, pieces, df, avgLen }

export async function manualHtml() {
  const file = path.join(process.cwd(), 'index.html');
  try {
    const st = fs.statSync(file);
    return { key: `${st.size}:${st.mtimeMs}`, html: fs.readFileSync(file, 'utf8') };
  } catch {
    const { html, base } = await readSource();
    return { key: base || String(html.length), html };
  }
}

/** HTML → readable text, one line per heading, list item, table row or paragraph. */
export function toText(html) {
  return String(html)
    .replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<span class="chev"[^>]*>[\s\S]*?<\/span>/gi, ' ')
    .replace(/<button\b[\s\S]*?<\/button>/gi, ' ')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<br\s*\/?>|<\/(p|li|tr|h[1-6]|div|ul|ol|table|thead|tbody|section)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&mdash;/g, ':').replace(/&ndash;/g, '-')
    .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').replace(/\s*\|\s*$/, '').trim()).filter((l) => l && l !== '-' && l !== '|')
    .join('\n');
}

/** A text cut into pieces at line ends, each at most about `max` characters. */
function cut(text, max) {
  const out = [];
  let cur = '';
  for (const line of text.split('\n')) {
    if (cur && cur.length + line.length + 1 > max) { out.push(cur); cur = ''; }
    cur = cur ? cur + '\n' + line : line.slice(0, max * 2);
  }
  if (cur) out.push(cur);
  return out;
}

// Words that say nothing about the topic (English and Roman Urdu).
const STOP = new Set(`a an the and or but if of to in on at by for from with without into about as is are was were be been being
do does did done have has had can could should would will shall may might must not no yes this that these those it its i me my we our
you your he she they them their there here what which who whom whose when where why how all any each every some such than then too
very just also only own same so up down out over under again more most other s t please tell want need know give get show find
ka ki ke ko ha hai hain hy he ho hon mein ma me mai main se sa sy aur or kr kar karna krna karen kren karein kya kia kaise kese kesy
kaisay kab kahan kidr kidhar kon kaun konsa kis kisi ye yeh wo woh us un is in ap aap tum hum mujhe muje hamein hume batao btao
bataen bta chahiye chahye wala wali waly wale bhi b ab jab tab to tou na nahi ni nhi hota hoti hote hona ga gi ge raha rahi rahe`.split(/\s+/));

function stem(w) {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && w.endsWith('es') && !w.endsWith('ses')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

export function words(text) {
  return (String(text).toLowerCase().normalize('NFKD').match(/[a-z0-9]+/g) || [])
    .filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
}

/**
 * The manual as text: [{ panel, dept, text, cards: [{ index, title, text }] }], in page order.
 * text = the page's own text outside its cards (header, banners).
 */
export function readPages(html) {
  const all = divs(html);
  const pages = [];
  for (const p of all) {
    const id = attr(p.open, 'id');
    if (!id.startsWith('panel-') || !hasClass(p.open, 'tab-panel') || p.end < 0) continue;
    const panel = id.slice('panel-'.length);
    if (SKIP_PANELS.has(panel)) continue;
    const body = html.slice(p.start, p.end);
    const h2 = /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(body);
    const dept = h2 ? toText(h2[1]).replace(/\n/g, ' ') : panel;
    const cards = all.filter((d) => d.parent === p && hasClass(d.open, 'acc') && d.end > 0);
    // the page's own text (header, banners, anything outside the cards)
    let rest = body;
    for (const c of [...cards].reverse()) rest = rest.slice(0, c.start - p.start) + '\n' + rest.slice(c.end - p.start);
    pages.push({
      panel, dept, text: toText(rest),
      cards: cards.map((c, index) => {
        const cardHtml = html.slice(c.start, c.end);
        return { index, title: cardTitle(cardHtml), text: toText(cardHtml) };
      }),
    });
  }
  return pages;
}

/** The Emergency Protocol box that the page's script shows on every department page. */
export function emergencyText(html) {
  const em = /DISCLAIMER\s*=\s*`([\s\S]*?)`/.exec(html);
  return em ? toText(em[1]) : '';
}

function build(html) {
  const pieces = [];
  for (const { panel, dept, text, cards } of readPages(html)) {
    cut(text, PIECE_CHARS).forEach((t) => {
      if (t.length > 40) pieces.push({ panel, dept, card: null, title: dept, text: t });
    });
    for (const c of cards) {
      const parts = cut(c.text, PIECE_CHARS);
      parts.forEach((t, i) => pieces.push({ panel, dept, card: c.index, title: parts.length > 1 ? `${c.title} (part ${i + 1})` : c.title, text: t }));
    }
  }
  const em = emergencyText(html);
  if (em) pieces.push({ panel: 'ov', dept: 'All Staff', card: null, title: 'Emergency Protocol: All Staff', text: em });
  // BM25 statistics; the department and card titles count three times
  const df = new Map();
  let total = 0;
  for (const pc of pieces) {
    const tf = new Map();
    const add = (w, n) => tf.set(w, (tf.get(w) || 0) + n);
    words(pc.text).forEach((w) => add(w, 1));
    words(`${pc.dept} ${pc.title}`).forEach((w) => add(w, 3));
    pc.tf = tf;
    pc.len = [...tf.values()].reduce((a, b) => a + b, 0);
    total += pc.len;
    for (const w of tf.keys()) df.set(w, (df.get(w) || 0) + 1);
  }
  return { pieces, df, avgLen: total / Math.max(1, pieces.length) };
}

async function index() {
  const { key, html } = await manualHtml();
  if (!cache || cache.key !== key) cache = { key, ...build(html) };
  return cache;
}

/**
 * The pieces of the manual that best match the question: [{ n, panel, dept, card, title, text }], best first,
 * together at most CONTEXT_CHARS characters. `extra` (an earlier question) counts half.
 * `only` = a Set of page keys to search in (default: every page).
 */
export async function searchManual(question, extra = '', only = null) {
  const { pieces, df, avgLen } = await index();
  const q = new Map();
  words(question).forEach((w) => q.set(w, (q.get(w) || 0) + 1));
  words(extra).forEach((w) => q.set(w, (q.get(w) || 0) + 0.5));
  if (!q.size) return [];
  const N = pieces.length;
  const scored = [];
  for (const pc of pieces) {
    if (only && !only.has(pc.panel)) continue;
    let score = 0;
    for (const [w, qw] of q) {
      const f = pc.tf.get(w);
      if (!f) continue;
      const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5));
      score += qw * idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * pc.len / avgLen));
    }
    if (score > 0) scored.push({ pc, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const best = scored[0]?.score || 0;
  const out = [];
  let size = 0;
  for (const { pc, score } of scored) {
    if (out.length >= MAX_PIECES || score < best * 0.25) break;
    if (size + pc.text.length > CONTEXT_CHARS && out.length) continue;
    out.push({ n: out.length + 1, panel: pc.panel, dept: pc.dept, card: pc.card, title: pc.title, text: pc.text });
    size += pc.text.length;
  }
  return out;
}

export function buildChatMessages(c) {
  const system = [
    'You are the help assistant of the Mir Neurology & Spine Center staff training manual.',
    'You answer staff questions using ONLY the manual excerpts given with the question.',
    'Rules:',
    '- If the excerpts do not contain the answer, say clearly that you could not find it in the manual, and suggest the section that may help or to ask a supervisor. Never guess or invent policies, steps, numbers, phone or fax numbers, codes or names.',
    '- Always answer in clear, professional English, even when the question is written in Roman Urdu, Urdu or another language.',
    '- Never use long dashes (— or a spaced –) as punctuation: use a colon, a comma or a full stop.',
    '- Be short and practical: the direct answer first, then numbered steps or "- " bullet points if that helps. Use **bold** for key words.',
    '- After each fact, cite the excerpt it comes from, like [2]. Use only the numbers of the excerpts given.',
    '- Do not give medical advice beyond what the manual says. Never ask for, repeat or invent patient information.',
  ].join('\n');
  const excerpts = c.sources.length
    ? c.sources.map((s) => `[${s.n}] ${s.dept} → ${s.title}\n${s.text}`).join('\n\n')
    : '(nothing in the manual matched this question)';
  const user = [
    '<manual_excerpts>',
    excerpts,
    '</manual_excerpts>',
    c.history ? `\n<earlier_in_this_chat>\n${c.history}\n</earlier_in_this_chat>` : '',
    '',
    `Question: ${c.question}`,
  ].join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** The model's answer, tidied: no thinking tags, only citations of excerpts that exist. */
export function cleanAnswer(text, count) {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/\[(\d+)\]/g, (m, n) => (Number(n) >= 1 && Number(n) <= count ? m : ''))
    .split('\n').map((l) => undashText(l)).join('\n') // no long dashes, even if the model writes them
    .trim()
    .slice(0, 8000);
}
