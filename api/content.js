// Content updates: an admin gives new information (typed or from a file) for one card of the manual; the AI
// on the Mac mini merges it into the card (job kind 'content' in api/ai-quiz.js); the admin compares old and
// new and approves, and only then is index.html changed (a commit on GitHub, which Vercel publishes).
//
// Admins only:
//   GET  /api/content?action=sections          { mode, sections: [{ panel, title, cards: [{ index, title, chars }] }] }
//   GET  /api/content                          { updates }  recent updates (no HTML)
//   GET  /api/content?id=5                     { update }   with old_html, new_html, info, changes
//   POST /api/content  { panel, card_index?, info, file_name?, phi_confirmed? }  → 201 { update }  (queues the AI)
//        without card_index the AI first reads the whole department and picks the card(s) to change (or none)
//   POST /api/content?action=apply&id=5        publish an update that is ready → { update, commit_url }
//   POST /api/content?action=reject&id=5       discard it (also stops the AI if it is still working)

import {
  pool, getAuth, audit, findPhi, parseBody, parseId, cleanText, cleanLine, withErrors,
} from './_lib.js';
import { clearIdle } from './_queue.js';
import {
  sourceMode, readSource, writeSource, listSections, findSection, checkSection, departmentScan, sha,
  MAX_CARD_CHARS, MAX_INFO_CHARS,
} from './_content.js';

const SCAN_CHARS = 40_000; // how much of a department the AI reads when it has to find the cards itself

const LIST_COLUMNS = `c.id, c.panel, c.card_index, c.department, c.card_title, c.file_name, c.status, c.error, c.commit_sha,
  c.note, c.group_id, c.created_at, c.updated_at, c.decided_at, length(c.info) AS info_chars,
  (SELECT count(*)::int FROM content_updates g WHERE g.group_id IS NOT NULL AND g.group_id = c.group_id) AS group_size,
  ru.full_name AS requested_by_name, du.full_name AS decided_by_name`;
const FROM = `content_updates c LEFT JOIN users ru ON ru.id = c.requested_by LEFT JOIN users du ON du.id = c.decided_by`;

async function getUpdate(id, full) {
  const { rows } = await pool.query(
    `SELECT ${LIST_COLUMNS}${full ? ', c.old_html, c.new_html, c.info, c.changes, c.old_hash' : ''} FROM ${FROM} WHERE c.id = $1`, [id]
  );
  return rows[0] || null;
}

function noSource(res) {
  return res.status(503).json({ error: 'Content updates are not set up yet: the GITHUB_TOKEN setting is missing in Vercel.' });
}

async function create(req, res, user) {
  const body = parseBody(req);
  if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });
  const panel = cleanLine(body.panel, 40);
  const auto = body.card_index === undefined || body.card_index === null || body.card_index === '';
  const index = auto ? null : Number(body.card_index);
  const info = cleanText(body.info, MAX_INFO_CHARS + 1);
  if (!panel) return res.status(400).json({ error: 'Choose a department.' });
  if (!auto && (!Number.isInteger(index) || index < 0)) return res.status(400).json({ error: 'That card is not valid. Reload the page.' });
  if (info.length < 5) return res.status(400).json({ error: 'Write or upload the new information first.' });
  if (info.length > MAX_INFO_CHARS) {
    return res.status(400).json({ error: `The new information is too long (over ${MAX_INFO_CHARS.toLocaleString()} characters). Send only the part for this card.` });
  }
  const phi = findPhi(info);
  if (phi.length) {
    if (body.phi_confirmed !== true) {
      return res.status(422).json({ error: `This text may contain patient information (${phi.join(', ')}). Patient details must not go into the manual.`, phi });
    }
    await audit(user, 'content.phi_confirmed', `${panel} #${index}: ${phi.join(', ')}`);
  }

  if (!sourceMode()) return noSource(res);
  const { html } = await readSource();
  const dept = listSections(html).find((p) => p.panel === panel)?.title;
  if (!dept) return res.status(404).json({ error: 'That department was not found. Reload the page and choose it again.' });
  let card = null;
  let scan = '';
  if (auto) {
    scan = departmentScan(html, panel, Math.max(8_000, SCAN_CHARS - info.length)).text;
  } else {
    card = findSection(html, panel, index);
    if (!card) return res.status(404).json({ error: 'That card was not found. Reload the page and choose it again.' });
    if (card.html.length > MAX_CARD_CHARS) {
      return res.status(400).json({ error: 'This card is too big for the AI to rewrite in one go. Please ask for it to be updated by hand.' });
    }
    const busy = await pool.query(
      `SELECT 1 FROM content_updates WHERE panel = $1 AND card_index = $2 AND status = 'pending' LIMIT 1`, [panel, index]
    );
    if (busy.rows.length) return res.status(409).json({ error: 'The AI is already working on this card. Wait for it to finish.' });
  }

  const client = await pool.connect();
  let id;
  try {
    await client.query('BEGIN');
    const ins = await client.query(
      `INSERT INTO content_updates (panel, card_index, department, card_title, old_html, old_hash, info, file_name, requested_by, scan)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [panel, index, cleanLine(dept, 200), card ? cleanLine(card.title, 300) : '', card ? card.html : '', card ? sha(card.html) : '',
        info, cleanLine(body.file_name, 300), user?.id ?? null, scan]
    );
    id = ins.rows[0].id;
    await client.query(
      `INSERT INTO ai_jobs (kind, update_id, count, requested_by) VALUES ($3, $1, 0, $2)`, [id, user?.id ?? null, auto ? 'route' : 'content']
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  await clearIdle();
  await audit(user, 'content.request', `${dept} → ${card ? card.title : '(AI picks the cards)'}`);
  return res.status(201).json({ update: await getUpdate(id, false) });
}

async function apply(res, user, id) {
  const u = await getUpdate(id, true);
  if (!u) return res.status(404).json({ error: 'Update not found.' });
  if (u.status !== 'ready') return res.status(409).json({ error: `This update is ${u.status}; it cannot be published.` });
  const problems = checkSection(u.old_html, u.new_html);
  if (problems.length) return res.status(422).json({ error: problems[0] });
  if (!sourceMode()) return noSource(res);

  const who = user ? user.full_name : 'an admin';
  const changes = u.changes ? '\n\n' + u.changes.split('\n').map((l) => '- ' + l).join('\n') : '';
  const message = `Content update: ${u.department} → ${u.card_title}${changes}\n\nRequested in the manual's Content Updates page; approved by ${who}.`;
  let saved;
  for (let attempt = 1; ; attempt++) {
    const { html, base } = await readSource();
    const card = findSection(html, u.panel, u.card_index);
    if (!card || sha(card.html) !== u.old_hash) {
      await pool.query(
        `UPDATE content_updates SET status = 'failed', error = $2, updated_at = now() WHERE id = $1 AND status = 'ready'`,
        [id, 'The card was changed by someone else after this update was made. Send the new information again.']
      );
      return res.status(409).json({ error: 'This card was changed after the AI made this update, so it was not published. Send the new information again.' });
    }
    const next = html.slice(0, card.start) + u.new_html + html.slice(card.end);
    try {
      saved = await writeSource(next, base, message);
      break;
    } catch (err) {
      if (err.conflict && attempt < 3) continue; // the file changed on GitHub at the same moment: read it again
      throw err;
    }
  }
  const { rows } = await pool.query(
    `UPDATE content_updates SET status = 'applied', commit_sha = $2, decided_by = $3, decided_at = now(), updated_at = now()
      WHERE id = $1 RETURNING id`, [id, saved.commit, user?.id ?? null]
  );
  await audit(user, 'content.apply', `${u.department} → ${u.card_title}`);
  return res.status(200).json({ update: rows.length ? await getUpdate(id, false) : null, commit_url: saved.url });
}

async function reject(res, user, id) {
  const { rows } = await pool.query(
    `UPDATE content_updates SET status = 'rejected', decided_by = $2, decided_at = now(), updated_at = now()
      WHERE id = $1 AND status IN ('pending', 'ready', 'failed', 'no_change') RETURNING department, card_title`, [id, user?.id ?? null]
  );
  if (!rows.length) return res.status(409).json({ error: 'This update has already been published or discarded.' });
  await pool.query(
    `UPDATE ai_jobs SET status = 'cancelled', finished_at = now(), updated_at = now()
      WHERE update_id = $1 AND status IN ('queued', 'working')`, [id]
  );
  await audit(user, 'content.reject', `${rows[0].department} → ${rows[0].card_title || '(no card chosen)'}`);
  return res.status(200).json({ update: await getUpdate(id, false) });
}

export default function handler(req, res) {
  return withErrors(req, res, async () => {
    const { role, user } = await getAuth(req);
    if (!role || role === 'pending') return res.status(401).json({ error: 'Please sign in.' });
    if (role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
    const id = req.query?.id !== undefined ? parseId(req.query.id) : undefined;
    if (id === null) return res.status(400).json({ error: 'Invalid id.' });
    const action = req.query?.action;

    if (req.method === 'GET') {
      if (action === 'sections') {
        const mode = sourceMode();
        if (!mode) return res.status(200).json({ mode: null, sections: [] });
        const { html } = await readSource();
        return res.status(200).json({ mode, sections: listSections(html) });
      }
      if (id) {
        const u = await getUpdate(id, true);
        if (!u) return res.status(404).json({ error: 'Update not found.' });
        delete u.old_hash;
        if (u.status === 'pending') {
          // a waiting admin keeps the queue visible to the worker; also report where the job stands
          const j = await pool.query(
            `SELECT status, attempts, error FROM ai_jobs WHERE update_id = $1 ORDER BY id DESC LIMIT 1`, [id]
          );
          u.job = j.rows[0] || null;
          if (u.job?.status === 'queued') await clearIdle();
        }
        return res.status(200).json({ update: u });
      }
      const { rows } = await pool.query(
        `SELECT ${LIST_COLUMNS} FROM ${FROM}
          WHERE c.status IN ('pending', 'ready') OR c.updated_at > now() - interval '60 days'
          ORDER BY c.id DESC LIMIT 60`
      );
      return res.status(200).json({ updates: rows });
    }

    if (req.method === 'POST') {
      if (!action) return create(req, res, user);
      if (!id) return res.status(400).json({ error: 'id is required.' });
      if (action === 'apply') return apply(res, user, id);
      if (action === 'reject') return reject(res, user, id);
      return res.status(400).json({ error: 'Unknown action.' });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  });
}
