// Content updates: an admin gives new information (typed or from a file) for one card of the manual; the AI
// on the Mac mini merges it into the card (job kind 'content' in api/ai-quiz.js); the admin compares old and
// new and approves, and only then is index.html changed (a commit on GitHub, which Vercel publishes).
//
// Admins only:
//   GET  /api/content?action=sections          { mode, sections: [{ panel, title, cards: [{ index, title, chars }] }] }
//   GET  /api/content                          { updates }  recent requests (no HTML); a request whose new
//                                              information went into several cards is ONE entry
//   GET  /api/content?id=5                     { update }   the request, with parts: one per card (old_html, new_html, changes…)
//   POST /api/content  { panel, card_index?, new_card?, info, file_name?, phi_confirmed? }  → 201 { update }  (queues the AI)
//        without card_index the AI first reads the whole department and picks the card(s) to change (or none),
//        and may propose a new card; new_card: true = the AI writes a new card, added at the end of the department
//        (card_title = its name, optional); new_department: true (+ department_name, optional) = the AI builds a whole
//        new department: page, sidebar button and overview tile
//   POST /api/content?action=apply&id=5  { skip?: [part ids] }  publish the request's ready cards in one commit
//   POST /api/content?action=reject&id=5       discard the whole request (also stops the AI if it is still working)
//   POST /api/content?action=again&id=5        "Send to AI again": the AI makes the request again from the same
//                                              information (the current result is replaced; not for published ones)
//   POST /api/content?action=unpublish&id=5    take a published request off the site again (one commit) and put it
//                                              back to "ready to review"; refused if what it added was changed since

import {
  pool, getAuth, audit, findPhi, parseBody, parseId, cleanText, cleanLine, withErrors,
} from './_lib.js';
import { clearIdle } from './_queue.js';
import {
  sourceMode, readSource, writeSource, listSections, findSection, checkSection, checkNewCard, departmentScan, sha,
  cardList, exampleCard, newCardSpot, newCardText, exampleAnyCard, departmentList, checkNewDept, newDeptKey, newDeptEdits,
  MAX_CARD_CHARS, MAX_INFO_CHARS,
} from './_content.js';

const SCAN_CHARS = 40_000; // how much of a department the AI reads when it has to find the cards itself

const LIST_COLUMNS = `c.id, c.panel, c.card_index, c.department, c.card_title, c.file_name, c.status, c.error, c.commit_sha,
  c.note, c.group_id, c.new_card, c.new_dept, c.created_at, c.updated_at, c.decided_at, length(c.info) AS info_chars,
  (SELECT count(*)::int FROM content_updates g WHERE g.group_id IS NOT NULL AND g.group_id = c.group_id) AS group_size,
  ru.full_name AS requested_by_name, du.full_name AS decided_by_name`;
const FROM = `content_updates c LEFT JOIN users ru ON ru.id = c.requested_by LEFT JOIN users du ON du.id = c.decided_by`;

async function getUpdate(id, full) {
  const { rows } = await pool.query(
    `SELECT ${LIST_COLUMNS}${full ? ', c.old_html, c.new_html, c.info, c.changes, c.old_hash' : ''} FROM ${FROM} WHERE c.id = $1`, [id]
  );
  return rows[0] || null;
}

// A request = its first row plus the rows the AI added for more cards (group_id = the first row's id).
async function getParts(headId, full) {
  const { rows } = await pool.query(
    `SELECT ${LIST_COLUMNS}${full ? ', c.old_html, c.new_html, c.changes, c.old_hash, c.dept_meta, c.info, c.title_fixed' : ''} FROM ${FROM}
      WHERE c.id = $1 OR c.group_id = $1 ORDER BY c.new_card, CASE WHEN c.new_card THEN NULL ELSE c.card_index END NULLS FIRST, c.id`, [headId]
  );
  return rows;
}

/** The request's overall state from its cards. */
function requestStatus(parts) {
  const has = (s) => parts.some((p) => p.status === s);
  if (has('pending')) return 'pending';
  if (has('ready')) return 'ready';
  if (has('applied')) return 'applied';
  if (parts.every((p) => p.status === 'no_change')) return 'no_change';
  if (has('failed') && !has('rejected')) return 'failed';
  return 'rejected';
}

function summarize(head, parts) {
  const cards = parts.filter((p) => p.card_title);
  return {
    ...head,
    status: requestStatus(parts),
    card_title: cards.map((p) => (p.new_dept ? '🆕 New department: ' : p.new_card ? '🆕 ' : '') + p.card_title).join(' + '),
    card_count: cards.length,
    decided_at: parts.map((p) => p.decided_at).filter(Boolean).sort().pop() || null,
    decided_by_name: parts.find((p) => p.decided_by_name)?.decided_by_name || null,
  };
}

/** A clear message when GitHub refuses (wrong token permissions, expired token…), else null. */
function githubProblem(err) {
  if (!/^GitHub /.test(err?.message || '')) return null;
  if (err.status === 401) return 'GitHub did not accept the access key (GITHUB_TOKEN): it is wrong or has expired. Make a new token and put it in Vercel.';
  if (err.status === 403 || err.status === 404) {
    return 'GitHub did not allow the change: the access key (GITHUB_TOKEN) may only read the manual. In GitHub, edit the token and set “Contents” to “Read and write”.';
  }
  return 'GitHub could not be reached or refused the change. Try again in a minute.';
}

function noSource(res) {
  return res.status(503).json({ error: 'Content updates are not set up yet: the GITHUB_TOKEN setting is missing in Vercel.' });
}

async function create(req, res, user) {
  const body = parseBody(req);
  if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });
  if (body.new_department === true) return createDept(req, res, user, body);
  const panel = cleanLine(body.panel, 40);
  const fresh = body.new_card === true;
  const ownTitle = fresh ? cleanLine(body.card_title, 120) : '';
  const auto = !fresh && (body.card_index === undefined || body.card_index === null || body.card_index === '');
  const index = auto || fresh ? null : Number(body.card_index);
  const info = cleanText(body.info, MAX_INFO_CHARS + 1);
  if (!panel) return res.status(400).json({ error: 'Choose a department.' });
  if (!auto && !fresh && (!Number.isInteger(index) || index < 0)) return res.status(400).json({ error: 'That card is not valid. Reload the page.' });
  const bad = await checkInfo(res, user, body, info, `${panel} #${index}`);
  if (bad) return bad;

  if (!sourceMode()) return noSource(res);
  const { html } = await readSource();
  const dept = listSections(html).find((p) => p.panel === panel)?.title;
  if (!dept) return res.status(404).json({ error: 'That department was not found. Reload the page and choose it again.' });
  let card = null;
  let scan = '';
  let example = '';
  if (auto) {
    scan = departmentScan(html, panel, Math.max(8_000, SCAN_CHARS - info.length)).text;
  } else if (fresh) {
    scan = cardList(html, panel);
    example = exampleCard(html, panel);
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

  const id = await queue({
    panel, card_index: index, department: cleanLine(dept, 200),
    card_title: card ? cleanLine(card.title, 300) : fresh ? ownTitle || 'New card' : '', title_fixed: !!ownTitle,
    old_html: card ? card.html : '', old_hash: card ? sha(card.html) : '', info, file_name: cleanLine(body.file_name, 300),
    requested_by: user?.id ?? null, scan, new_card: fresh, example_html: example,
  }, auto ? 'route' : fresh ? 'newcard' : 'content');
  await audit(user, 'content.request', `${dept} → ${card ? card.title : fresh ? '(new card)' : '(AI picks the cards)'}`);
  return res.status(201).json({ update: await getUpdate(id, false) });
}

/** Length and patient-information checks of the new information; returns the response if it is refused. */
async function checkInfo(res, user, body, info, where) {
  if (info.length < 5) return res.status(400).json({ error: 'Write or upload the new information first.' });
  if (info.length > MAX_INFO_CHARS) {
    return res.status(400).json({ error: `The new information is too long (over ${MAX_INFO_CHARS.toLocaleString()} characters). Send only the part that matters.` });
  }
  const phi = findPhi(info);
  if (phi.length) {
    if (body.phi_confirmed !== true) {
      return res.status(422).json({ error: `This text may contain patient information (${phi.join(', ')}). Patient details must not go into the manual.`, phi });
    }
    await audit(user, 'content.phi_confirmed', `${where}: ${phi.join(', ')}`);
  }
  return null;
}

/** Saves the request and queues the AI's job (kind); returns the request's id. */
async function queue(row, kind) {
  const cols = Object.keys(row);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ins = await client.query(
      `INSERT INTO content_updates (${cols.join(', ')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING id`,
      cols.map((c) => row[c])
    );
    const id = ins.rows[0].id;
    await client.query(`INSERT INTO ai_jobs (kind, update_id, count, requested_by) VALUES ($3, $1, 0, $2)`, [id, row.requested_by, kind]);
    await client.query('COMMIT');
    await clearIdle();
    return id;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// A whole new department: the AI names it (unless the admin did) and writes its page.
async function createDept(req, res, user, body) {
  const name = cleanLine(body.department_name, 40);
  const info = cleanText(body.info, MAX_INFO_CHARS + 1);
  const bad = await checkInfo(res, user, body, info, `new department ${name}`);
  if (bad) return bad;
  if (!sourceMode()) return noSource(res);
  const { html } = await readSource();
  if (name && listSections(html).some((d) => d.title.toLowerCase().includes(name.toLowerCase()))) {
    return res.status(409).json({ error: `A department called “${name}” already exists. Choose it in the list, or give the new one another name.` });
  }
  const id = await queue({
    panel: '', department: name || 'New department', card_title: name || 'New department', title_fixed: !!name,
    old_html: '', old_hash: '', info, file_name: cleanLine(body.file_name, 300), requested_by: user?.id ?? null,
    scan: departmentList(html), new_dept: true, example_html: exampleAnyCard(html),
  }, 'newdept');
  await audit(user, 'content.request', `new department → ${name || '(the AI names it)'}`);
  return res.status(201).json({ update: await getUpdate(id, false) });
}

// Publishing a new department: its sidebar button, overview tile and page, in one commit.
async function applyDept(res, user, p) {
  let meta;
  try { meta = JSON.parse(p.dept_meta); } catch { meta = null; }
  const problems = meta ? checkNewDept(p.new_html, meta) : ['The new department’s details are missing.'];
  if (problems.length) return res.status(422).json({ error: problems[0] });
  if (!sourceMode()) return noSource(res);
  const lines = p.changes ? '\n' + p.changes.split('\n').map((l) => '- ' + l).join('\n') + '\n' : '';
  const message = `Content update: new department → ${meta.name}\n${lines}\nRequested in the manual's Content Updates page; approved by ${user ? user.full_name : 'an admin'}.`;
  let saved;
  let key;
  for (let attempt = 1; ; attempt++) {
    const { html, base } = await readSource();
    if (listSections(html).some((d) => d.title === `${meta.icon} ${meta.heading}`)) {
      return res.status(409).json({ error: 'This department is already in the manual.' });
    }
    key = newDeptKey(html, meta.name);
    const edits = newDeptEdits(html, meta, p.new_html, key);
    if (edits.error) return res.status(409).json({ error: edits.error });
    let next = html;
    for (const e of edits.sort((x, y) => y.start - x.start)) next = next.slice(0, e.start) + e.html + next.slice(e.end);
    try {
      saved = await writeSource(next, base, message);
      break;
    } catch (err) {
      if (err.conflict && attempt < 3) continue;
      throw err;
    }
  }
  await pool.query(
    `UPDATE content_updates SET status = 'applied', panel = $2, commit_sha = $3, decided_by = $4, decided_at = now(), updated_at = now()
      WHERE id = $1`, [p.id, key, saved.commit, user?.id ?? null]
  );
  await audit(user, 'content.apply', `new department → ${meta.name}`);
  return res.status(200).json({ commit_url: saved.url, published: 1, panel: key });
}

async function apply(req, res, user, id) {
  const first = await getUpdate(id, false);
  if (!first) return res.status(404).json({ error: 'Update not found.' });
  const headId = first.group_id || first.id;
  const parts = await getParts(headId, true);
  if (parts.some((p) => p.status === 'pending')) return res.status(409).json({ error: 'The AI is still working on this request.' });
  const skip = new Set((parseBody(req)?.skip || []).map(String));
  const ready = parts.filter((p) => p.status === 'ready');
  const chosen = ready.filter((p) => !skip.has(String(p.id)));
  if (!ready.length) return res.status(409).json({ error: 'Nothing in this request is waiting to be published.' });
  if (!chosen.length) return res.status(400).json({ error: 'Choose at least one card to publish, or discard the request.' });
  if (chosen[0].new_dept) return applyDept(res, user, chosen[0]);
  for (const p of chosen) {
    const problems = p.new_card ? checkNewCard(p.new_html) : checkSection(p.old_html, p.new_html);
    if (problems.length) return res.status(422).json({ error: `${p.card_title}: ${problems[0]}` });
  }
  if (!sourceMode()) return noSource(res);

  const who = user ? user.full_name : 'an admin';
  const lines = chosen.map((p) => {
    const ch = p.changes ? p.changes.split('\n').map((l) => '  - ' + l).join('\n') : '';
    return `- ${p.new_card ? 'NEW CARD: ' : ''}${p.card_title}${ch ? '\n' + ch : ''}`;
  }).join('\n');
  const title = chosen.length === 1 ? chosen[0].card_title : `${chosen.length} cards`;
  const message = `Content update: ${first.department} → ${title}\n\n${lines}\n\nRequested in the manual's Content Updates page; approved by ${who}.`;
  let saved;
  for (let attempt = 1; ; attempt++) {
    const { html, base } = await readSource();
    const spots = [];
    for (const p of chosen) {
      if (p.new_card) {
        // goes right after the card the AI chose (which must not have changed), or at the end of the department
        const spot = newCardSpot(html, p.panel, p.card_index);
        if (!spot || (p.card_index !== null && sha(spot.anchor.html) !== p.old_hash)) {
          await pool.query(
            `UPDATE content_updates SET status = 'failed', error = $2, updated_at = now() WHERE id = $1 AND status = 'ready'`,
            [p.id, 'The card this new card was to follow was changed after the AI wrote it. Send the new information again.']
          );
          return res.status(409).json({ error: `The place for the new card “${p.card_title}” changed after the AI wrote it, so nothing was published. Send the new information again.` });
        }
        spots.push({ start: spot.at, end: spot.at, html: newCardText(p.card_title, p.new_html), id: Number(p.id) });
        continue;
      }
      const card = findSection(html, p.panel, p.card_index);
      if (!card || sha(card.html) !== p.old_hash) {
        await pool.query(
          `UPDATE content_updates SET status = 'failed', error = $2, updated_at = now() WHERE id = $1 AND status = 'ready'`,
          [p.id, 'The card was changed by someone else after this update was made. Send the new information again.']
        );
        return res.status(409).json({ error: `“${p.card_title}” was changed after the AI made this update, so nothing was published. Send the new information again.` });
      }
      spots.push({ start: card.start, end: card.end, html: p.new_html, id: Number(p.id) });
    }
    // change from the end of the file backwards, so earlier positions stay valid (new cards at the same place:
    // the later one first, so they end up in the order they were made)
    spots.sort((x, y) => y.start - x.start || y.id - x.id);
    let next = html;
    for (const sp of spots) next = next.slice(0, sp.start) + sp.html + next.slice(sp.end);
    try {
      saved = await writeSource(next, base, message);
      break;
    } catch (err) {
      if (err.conflict && attempt < 3) continue; // the file changed on GitHub at the same moment: read it again
      throw err;
    }
  }
  await pool.query(
    `UPDATE content_updates SET status = 'applied', commit_sha = $2, decided_by = $3, decided_at = now(), updated_at = now()
      WHERE id = ANY($1::bigint[])`, [chosen.map((p) => p.id), saved.commit, user?.id ?? null]
  );
  const left = ready.filter((p) => skip.has(String(p.id)));
  if (left.length) {
    await pool.query(
      `UPDATE content_updates SET status = 'rejected', decided_by = $2, decided_at = now(), updated_at = now()
        WHERE id = ANY($1::bigint[])`, [left.map((p) => p.id), user?.id ?? null]
    );
  }
  await audit(user, 'content.apply', `${first.department} → ${chosen.map((p) => p.card_title).join(' + ')}`);
  return res.status(200).json({ commit_url: saved.url, published: chosen.length });
}

/** Where a published part is in the file now, and what puts the file back: [{ start, end, html }] or { error }. */
function undoSpots(html, p) {
  // where `text` is, exactly once; also finds it if the file uses Windows line ends (a local copy)
  const win = html.includes('\r\n');
  const once = (text) => {
    for (const t of win ? [text, text.replace(/\r?\n/g, '\r\n')] : [text]) {
      const i = html.indexOf(t);
      if (i >= 0 && html.indexOf(t, i + 1) < 0) return { i, len: t.length, crlf: t !== text };
    }
    return null;
  };
  const changed = { error: `“${p.card_title}” was changed on the site after it was published, so it cannot be taken back automatically. Make the change with a new update instead.` };
  if (p.new_dept) {
    let meta;
    try { meta = JSON.parse(p.dept_meta); } catch { return changed; }
    const added = newDeptEdits(html, meta, p.new_html, p.panel);
    if (added.error || !p.panel) return changed;
    const spots = [];
    for (const a of added) {
      const at = once(a.html);
      if (!at) return changed;
      spots.push({ start: at.i, end: at.i + at.len, html: '' });
    }
    return spots;
  }
  if (p.new_card) {
    const text = newCardText(p.card_title, p.new_html);
    const at = once(text);
    return at ? [{ start: at.i, end: at.i + at.len, html: '' }] : changed;
  }
  const at = once(p.new_html);
  if (!at) return changed;
  return [{ start: at.i, end: at.i + at.len, html: at.crlf ? p.old_html.replace(/\r?\n/g, '\r\n') : p.old_html }];
}

// Unpublish: everything the request put on the site comes off again, and the request is back in review.
async function unpublish(res, user, id) {
  const first = await getUpdate(id, false);
  if (!first) return res.status(404).json({ error: 'Update not found.' });
  const headId = first.group_id || first.id;
  const done = (await getParts(headId, true)).filter((p) => p.status === 'applied');
  if (!done.length) return res.status(409).json({ error: 'Only a published update can be taken off the site.' });
  if (!sourceMode()) return noSource(res);
  const what = done.map((p) => (p.new_dept ? 'new department ' : p.new_card ? 'new card ' : '') + p.card_title).join(' + ');
  const message = `Content update taken back: ${first.department} → ${what}\n\nTaken off the live manual by ${user ? user.full_name : 'an admin'} in the Content Updates page; it is back there for review.`;
  let saved;
  for (let attempt = 1; ; attempt++) {
    const { html, base } = await readSource();
    const spots = [];
    for (const p of done) {
      const r = undoSpots(html, p);
      if (r.error) return res.status(409).json({ error: r.error });
      spots.push(...r);
    }
    spots.sort((x, y) => y.start - x.start);
    let next = html;
    for (const sp of spots) next = next.slice(0, sp.start) + sp.html + next.slice(sp.end);
    try {
      saved = await writeSource(next, base, message);
      break;
    } catch (err) {
      if (err.conflict && attempt < 3) continue;
      throw err;
    }
  }
  await pool.query(
    `UPDATE content_updates SET status = 'ready', commit_sha = '', error = '', decided_by = NULL, decided_at = NULL,
            panel = CASE WHEN new_dept THEN '' ELSE panel END, updated_at = now()
      WHERE id = ANY($1::bigint[])`, [done.map((p) => p.id)]
  );
  await audit(user, 'content.unpublish', `${first.department} → ${what}`);
  return res.status(200).json({ commit_url: saved.url, unpublished: done.length });
}

// Send to AI again: the request starts over as it was sent (same information, same kind of job), with the
// manual as it is now. Extra cards the AI had added to the request are dropped; it picks them again.
async function again(res, user, id) {
  const first = await getUpdate(id, false);
  if (!first) return res.status(404).json({ error: 'Update not found.' });
  const headId = first.group_id || first.id;
  const parts = await getParts(headId, true);
  if (parts.some((p) => p.status === 'pending')) return res.status(409).json({ error: 'The AI is already working on this request.' });
  if (parts.some((p) => p.status === 'applied')) {
    return res.status(409).json({ error: 'This update is published. Unpublish it first, then send it to the AI again.' });
  }
  const head = parts.find((p) => String(p.id) === String(headId));
  const k = await pool.query('SELECT kind FROM ai_jobs WHERE update_id = $1 ORDER BY id LIMIT 1', [headId]);
  const kind = k.rows[0]?.kind || (head.new_dept ? 'newdept' : head.new_card ? 'newcard' : head.card_index === null ? 'route' : 'content');
  if (!sourceMode()) return noSource(res);
  const { html } = await readSource();

  const row = { // what the request looks like before the AI's work, for each kind
    status: 'pending', new_html: null, changes: '', error: '', note: '', group_id: null, commit_sha: '',
    decided_by: null, decided_at: null, dept_meta: '',
  };
  if (kind === 'newdept') {
    Object.assign(row, {
      panel: '', department: head.title_fixed ? head.department : 'New department', card_title: head.title_fixed ? head.department : 'New department',
      scan: departmentList(html), example_html: exampleAnyCard(html),
    });
  } else {
    if (!listSections(html).some((d) => d.panel === head.panel)) {
      return res.status(404).json({ error: 'This department is no longer in the manual. Send the information again from the form.' });
    }
    if (kind === 'route') {
      Object.assign(row, {
        card_index: null, card_title: '', old_html: '', old_hash: '', new_card: false, example_html: '',
        scan: departmentScan(html, head.panel, Math.max(8_000, SCAN_CHARS - head.info.length)).text,
      });
    } else if (kind === 'newcard') {
      Object.assign(row, {
        card_index: null, card_title: head.title_fixed ? head.card_title : 'New card', old_hash: '',
        scan: cardList(html, head.panel), example_html: exampleCard(html, head.panel),
      });
    } else {
      // the same card, as it is now (it must still be the same card)
      const card = findSection(html, head.panel, head.card_index);
      if (!card || card.title !== head.card_title) {
        return res.status(409).json({ error: 'That card has moved or been renamed. Send the information again from the form.' });
      }
      if (card.html.length > MAX_CARD_CHARS) return res.status(400).json({ error: 'This card is too big for the AI to rewrite in one go.' });
      Object.assign(row, { old_html: card.html, old_hash: sha(card.html) });
    }
  }
  const cols = Object.keys(row);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`UPDATE ai_jobs SET status = 'cancelled', finished_at = now(), updated_at = now()
                          WHERE update_id IN (SELECT id FROM content_updates WHERE id = $1 OR group_id = $1) AND status IN ('queued', 'working')`, [headId]);
    await client.query('DELETE FROM content_updates WHERE group_id = $1 AND id <> $1', [headId]);
    await client.query(
      `UPDATE content_updates SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1`,
      [headId, ...cols.map((c) => row[c])]
    );
    await client.query(`INSERT INTO ai_jobs (kind, update_id, count, requested_by) VALUES ($3, $1, 0, $2)`, [headId, user?.id ?? null, kind]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  await clearIdle();
  await audit(user, 'content.again', `${first.department} → ${first.card_title || '(AI picks the cards)'}`);
  return res.status(200).json({ ok: true, id: headId });
}

async function reject(res, user, id) {
  const first = await getUpdate(id, false);
  if (!first) return res.status(404).json({ error: 'Update not found.' });
  const headId = first.group_id || first.id;
  const { rows } = await pool.query(
    `UPDATE content_updates SET status = 'rejected', decided_by = $2, decided_at = now(), updated_at = now()
      WHERE (id = $1 OR group_id = $1) AND status IN ('pending', 'ready', 'failed', 'no_change') RETURNING id, card_title`,
    [headId, user?.id ?? null]
  );
  if (!rows.length) return res.status(409).json({ error: 'This update has already been published or discarded.' });
  await pool.query(
    `UPDATE ai_jobs SET status = 'cancelled', finished_at = now(), updated_at = now()
      WHERE update_id = ANY($1::bigint[]) AND status IN ('queued', 'working')`, [rows.map((r) => r.id)]
  );
  await audit(user, 'content.reject', `${first.department} → ${rows.map((r) => r.card_title).filter(Boolean).join(' + ') || '(no card chosen)'}`);
  return res.status(200).json({ ok: true });
}

export default function handler(req, res) {
  return withErrors(req, res, () => route(req, res).catch((err) => {
    const msg = githubProblem(err);
    if (!msg) throw err;
    console.error(req.method, req.url, err.message);
    return res.status(502).json({ error: msg });
  }));
}

async function route(req, res) {
  {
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
        const first = await getUpdate(id, false);
        if (!first) return res.status(404).json({ error: 'Update not found.' });
        const headId = first.group_id || first.id;
        const parts = await getParts(headId, true);
        const head = parts.find((p) => String(p.id) === String(headId)) || first;
        const info = await pool.query('SELECT info FROM content_updates WHERE id = $1', [headId]);
        parts.forEach((p) => {
          delete p.old_hash;
          delete p.info; // sent once, on the request
          try { p.dept_meta = p.dept_meta ? JSON.parse(p.dept_meta) : null; } catch { p.dept_meta = null; }
        });
        const u = { ...summarize(head, parts), info: info.rows[0]?.info || '', parts };
        const waiting = parts.find((p) => p.status === 'pending');
        if (waiting) {
          // a waiting admin keeps the queue visible to the worker; also report where the job stands
          const j = await pool.query(
            `SELECT status, attempts, error FROM ai_jobs WHERE update_id = $1 ORDER BY id DESC LIMIT 1`, [waiting.id]
          );
          u.job = j.rows[0] || null;
          u.finding = waiting.card_index === null && !waiting.new_card && !waiting.new_dept;
          if (u.job?.status === 'queued') await clearIdle();
        }
        return res.status(200).json({ update: u });
      }
      const { rows } = await pool.query(
        `SELECT ${LIST_COLUMNS} FROM ${FROM}
          WHERE c.status IN ('pending', 'ready') OR c.updated_at > now() - interval '60 days'
          ORDER BY c.id DESC LIMIT 200`
      );
      // one entry per request
      const groups = new Map();
      for (const r of rows) {
        const key = String(r.group_id || r.id);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
      }
      const updates = [];
      for (const [key, parts] of groups) {
        const head = parts.find((p) => String(p.id) === key) || parts[parts.length - 1];
        // existing cards in page order, then new cards in the order they were made
        const at = (p) => (p.new_card ? -1 : p.card_index ?? -1);
        parts.sort((a, b) => Number(a.new_card) - Number(b.new_card) || at(a) - at(b) || Number(a.id) - Number(b.id));
        updates.push(summarize(head, parts));
      }
      updates.sort((a, b) => Number(b.id) - Number(a.id));
      return res.status(200).json({ updates: updates.slice(0, 60) });
    }

    if (req.method === 'POST') {
      if (!action) return create(req, res, user);
      if (!id) return res.status(400).json({ error: 'id is required.' });
      if (action === 'apply') return apply(req, res, user, id);
      if (action === 'reject') return reject(res, user, id);
      if (action === 'unpublish') return unpublish(res, user, id);
      if (action === 'again') return again(res, user, id);
      return res.status(400).json({ error: 'Unknown action.' });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }
}
