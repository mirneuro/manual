// The chatbot's answer to "what is my quiz result?". It is written here from the database, not by the AI: the
// numbers are always exact, it comes at once, and a person only ever gets their own results.
// (Files starting with "_" are not routes.)

import { pool } from './_lib.js';
import { BANKS } from './_banks.js';
import { words } from './_manual-search.js';
import { undashText } from './_undash.js';

const PASS_PERCENT = 80;
const MAX_TRIES = 2; // the same rules as api/exam.js
const MAX_LISTED = 25;

const QUIZ = /\bqui(?:z|zz?es|zes|zs)\b/i;
const ASKS = /\b(?:results?|scores?|scored|marks?|grades?|percent(?:age)?|pass(?:ed)?|fail(?:ed)?|tries|try|attempts?|natija|nateeja|number|numbers)\b/i;
const OWN = /\b(?:my|mine|i|me|mera|meri|mere|maine|mene|mai|main|mein|mujhe|muje|apna|apni|apne)\b/i;
// "my score", "did I pass?": clear without the word quiz, unless it is about a patient, a lab or a claim
const OWN_SCORE = /\b(?:my|mera|meri|mere|apna|apni|apne)\s+(?:\w+\s+){0,2}(?:scores?|marks|grades?|results?)\b|\b(?:did|have)\s+i\s+(?:pass|fail)(?:ed)?\b/i;
const CLINICAL = /\b(?:patients?|labs?|blood|urine|mri|ct|eeg|emg|ncs|imaging|biopsy|tests?|claims?|vitals?|nihss|moca|mmse|phq|scales?|referrals?|auth)\b/i;
// how the quizzes work, not how this person did: the manual answers that
const HOWTO = /\b(?:how (?:do|can|should) (?:i|we|you)|how to|what happens|passing score|(?:score|marks|percent(?:age)?) (?:do i |is |are )?(?:need(?:ed)?|required)|need to pass|required to pass)\b/i;
const SEE = /\b(?:see|check|view|find|look up)\b/i;

const GENERIC = new Set(words(`quiz quizzes knowledge compliance certificate test exam training staff general
  medical patient flow clinical communication management operations procedures principles programs workflows`));
// first letters only, so "schedulers" finds "Scheduling"
const short = (w) => w.slice(0, 7);
const titleWords = (t) => [...new Set(words(t).filter((w) => !GENERIC.has(w)).map(short))];

/** True when the question is about the person's own quiz results. */
export function asksForResults(question) {
  const q = String(question);
  if (HOWTO.test(q) && !(SEE.test(q) && QUIZ.test(q))) return false;
  if (QUIZ.test(q)) return ASKS.test(q) && (OWN.test(q) || /\bresults?\b/i.test(q));
  return OWN_SCORE.test(q) && !CLINICAL.test(q);
}

/** The quiz titles the question names, best match first (at least half of a title's own words). */
function named(question, titles) {
  const q = new Set(words(question).map(short));
  const hits = titles.map((title) => {
    const own = titleWords(title);
    return { title, part: own.length ? own.filter((w) => q.has(w)).length / own.length : 0 };
  }).filter((h) => h.part >= 0.5);
  const best = Math.max(0, ...hits.map((h) => h.part));
  return hits.filter((h) => h.part === best).map((h) => h.title);
}

function dateFormat(tz) {
  const opts = { year: 'numeric', month: 'short', day: 'numeric' };
  try { return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: String(tz || 'America/New_York') }); }
  catch { return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'America/New_York' }); }
}

const LINK = (admin) => [admin
  ? { n: 1, panel: 'results', dept: 'Quiz Results', card: null, title: 'all staff results' }
  : { n: 1, panel: 'myresults', dept: 'My Quiz Results', card: null, title: 'all your results' }];

/**
 * { answer, sources } when the question is about the person's own quiz results, otherwise null.
 * lastQ = the question before it, so "and HIPAA?" after "my quiz results" works too.
 */
export async function answerResults({ question, lastQ, user, admin, tz }) {
  const direct = asksForResults(question);
  const followUp = !direct && !!lastQ && asksForResults(lastQ) && words(question).length <= 4 && !HOWTO.test(question);
  if (!direct && !followUp) return null;

  if (admin) {
    if (!direct) return null;
    return {
      answer: 'Quiz results are kept for staff accounts, so there are none for your admin account. You can see the results of all staff on the **Quiz Results** page.',
      sources: LINK(true),
    };
  }

  const [res, att, pub] = await Promise.all([
    pool.query(
      `SELECT r.quiz, r.correct, r.total, r.score, r.passed, r.ended_early, r.created_at, a.quiz_key
         FROM quiz_results r LEFT JOIN exam_attempts a ON a.id = r.attempt_id
        WHERE r.user_id = $1 ORDER BY r.created_at DESC, r.id DESC`, [user.id]),
    pool.query('SELECT quiz_key, quiz_title, status FROM exam_attempts WHERE user_id = $1', [user.id]),
    pool.query(`SELECT title FROM quizzes WHERE status = 'published'`),
  ]);
  const titles = [...new Set([
    ...res.rows.map((r) => r.quiz), ...att.rows.map((a) => a.quiz_title),
    ...Object.values(BANKS).map((b) => b.title), ...pub.rows.map((p) => p.title),
  ])];
  const pick = named(question, titles);
  if (followUp && !pick.length) return null; // about something else

  const day = dateFormat(tz);
  const clean = (t) => undashText(t, { title: true });
  const line = (r) => `${r.correct} of ${r.total} correct (**${r.score}%**), ${r.passed ? '✅ passed' : '❌ not passed'}, ${day.format(new Date(r.created_at))}${r.ended_early ? ', ended early' : ''}`;
  const footer = `You need ${PASS_PERCENT}% to pass, and each quiz can be taken ${MAX_TRIES} times. I can only show your own results.`;
  const triesLeft = (title) => {
    const saved = res.rows.filter((r) => r.quiz === title).length;
    const started = att.rows.filter((a) => a.quiz_title === title).length;
    return Math.max(0, MAX_TRIES - Math.max(saved, started));
  };
  const open = (title) => att.rows.some((a) => a.quiz_title === title && a.status === 'open');
  const triesText = (title) => { const n = triesLeft(title); return n ? `${n} ${n === 1 ? 'try' : 'tries'} left` : 'no tries left'; };

  const done = [];
  if (pick.length) {
    for (const title of pick) {
      const mine = res.rows.filter((r) => r.quiz === title);
      if (mine.length) done.push(`**${clean(title)}** (${triesText(title)}):`, ...mine.map((r) => `- ${line(r)}`), '');
      else done.push(`You have no result for **${clean(title)}** yet (${triesText(title)}${open(title) ? ', one was started but not finished' : ''}).`, '');
    }
    return { answer: [...done, footer].join('\n'), sources: LINK(false) };
  }

  if (!res.rows.length) {
    return { answer: `You have no quiz results yet. When you finish a quiz in the **Quiz Center**, your score is saved and you can ask me for it here.\n\n${footer}`, sources: LINK(false) };
  }
  if (/\b(?:last|latest|newest|most recent|recent|akhri|aakhri|pichla|pichli)\b/i.test(question)) {
    const r = res.rows[0];
    return { answer: `Your latest quiz is **${clean(r.quiz)}**: ${line(r)} (${triesText(r.quiz)}).\n\n${footer}`, sources: LINK(false) };
  }
  // all results: the best try of each quiz, newest quiz first
  const byQuiz = new Map();
  for (const r of res.rows) byQuiz.set(r.quiz, [...(byQuiz.get(r.quiz) || []), r]);
  const list = [...byQuiz].map(([title, tries]) => ({ title, tries: tries.length, best: tries.reduce((a, b) => (b.score > a.score ? b : a)) }));
  const passed = list.filter((q) => q.best.passed), not = list.filter((q) => !q.best.passed);
  const item = (q) => `- **${clean(q.title)}**: ${line(q.best)}${q.tries > 1 ? ` (best of ${q.tries} tries)` : ''}${q.best.passed ? '' : `, ${triesText(q.title)}`}`;
  const group = (label, items) => (items.length ? ['', `**${label} (${items.length})**`, ...items.slice(0, MAX_LISTED).map(item), ...(items.length > MAX_LISTED ? [`- and ${items.length - MAX_LISTED} more on the My Quiz Results page`] : [])] : []);
  return {
    answer: [`You have taken ${list.length} ${list.length === 1 ? 'quiz' : 'quizzes'} and passed ${passed.length}.`,
      ...group('Passed', passed), ...group('Not passed yet', not), '', footer].join('\n'),
    sources: LINK(false),
  };
}
