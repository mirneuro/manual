// Training materials (presentations, meeting notes, …) that quizzes are generated from.
//
//   GET    /api/materials                 list (no content)          admin or AI key
//          ?status=new                    only materials with this status
//          ?include=content               include the full text
//   GET    /api/materials?id=5            one material with content  admin or AI key
//   POST   /api/materials                 add a material             admin
//   PUT    /api/materials?id=5            update                     admin (AI key: status only)
//   DELETE /api/materials?id=5            delete                     admin
//
// Text that looks like patient information is refused (422, with what was found) unless the admin confirms
// it is not real patient data (phi_confirmed: true); that confirmation is written to the admin activity log.

import {
  pool, getAuth, audit, findPhi, parseBody, parseId, cleanText, cleanLine, withErrors,
  MATERIAL_KINDS, MATERIAL_STATUSES, MAX_CONTENT_CHARS,
} from './_lib.js';

const LIST_COLUMNS = `id, title, kind, department, file_name, status, length(content) AS chars,
  created_at, updated_at,
  (SELECT count(*)::int FROM quizzes q WHERE q.material_id = training_materials.id) AS quiz_count`;

export default function handler(req, res) {
  return withErrors(req, res, async () => {
    const { role, user } = await getAuth(req);
    const phiBlocked = async (body, content, title) => {
      const phi = findPhi(content);
      if (!phi.length) return false;
      if (body.phi_confirmed !== true) {
        res.status(422).json({ error: `This text may contain patient information (${phi.join(', ')}). Patient details must not be stored in the manual.`, phi });
        return true;
      }
      await audit(user, 'material.phi_confirmed', `${title || 'material'}: ${phi.join(', ')}`);
      return false;
    };
    if (!role || role === 'pending') return res.status(401).json({ error: 'Please sign in.' });
    if (role !== 'admin' && role !== 'api') return res.status(403).json({ error: 'Admins only.' });
    const id = req.query?.id !== undefined ? parseId(req.query.id) : undefined;
    if (id === null) return res.status(400).json({ error: 'Invalid id.' });

    if (req.method === 'GET') {
      if (id) {
        const { rows } = await pool.query(`SELECT ${LIST_COLUMNS}, content FROM training_materials WHERE id = $1`, [id]);
        if (!rows.length) return res.status(404).json({ error: 'Material not found.' });
        return res.status(200).json({ material: rows[0] });
      }
      const status = req.query?.status;
      if (status && !MATERIAL_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status filter.' });
      const withContent = req.query?.include === 'content';
      const { rows } = await pool.query(
        `SELECT ${LIST_COLUMNS}${withContent ? ', content' : ''} FROM training_materials
          ${status ? 'WHERE status = $1' : ''} ORDER BY created_at DESC, id DESC`,
        status ? [status] : []
      );
      return res.status(200).json({ materials: rows });
    }

    if (req.method === 'POST') {
      if (role !== 'admin') return res.status(403).json({ error: 'Only an admin can add materials.' });
      const body = parseBody(req);
      if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });
      const title = cleanLine(body.title, 200);
      const kind = MATERIAL_KINDS.includes(body.kind) ? body.kind : 'other';
      const department = cleanLine(body.department, 100);
      const fileName = cleanLine(body.file_name, 255);
      const content = cleanText(body.content, MAX_CONTENT_CHARS + 1);
      if (!title) return res.status(400).json({ error: 'Title is required.' });
      if (!content) return res.status(400).json({ error: 'Content is empty.' });
      if (content.length > MAX_CONTENT_CHARS) return res.status(400).json({ error: 'Content is too long (max 1,000,000 characters).' });
      if (await phiBlocked(body, content, title)) return;
      const { rows } = await pool.query(
        `INSERT INTO training_materials (title, kind, department, file_name, content)
         VALUES ($1, $2, $3, $4, $5) RETURNING ${LIST_COLUMNS}`,
        [title, kind, department, fileName, content]
      );
      await audit(user, 'material.create', title);
      return res.status(201).json({ material: rows[0] });
    }

    if (req.method === 'PUT') {
      if (!id) return res.status(400).json({ error: 'id is required.' });
      const body = parseBody(req);
      if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });
      const sets = [];
      const vals = [];
      const add = (col, val) => { vals.push(val); sets.push(`${col} = $${vals.length}`); };

      if (body.status !== undefined) {
        if (!MATERIAL_STATUSES.includes(body.status)) return res.status(400).json({ error: 'Invalid status.' });
        add('status', body.status);
      }
      if (role === 'admin') {
        if (body.title !== undefined) {
          const t = cleanLine(body.title, 200);
          if (!t) return res.status(400).json({ error: 'Title cannot be empty.' });
          add('title', t);
        }
        if (body.kind !== undefined) add('kind', MATERIAL_KINDS.includes(body.kind) ? body.kind : 'other');
        if (body.department !== undefined) add('department', cleanLine(body.department, 100));
        if (body.content !== undefined) {
          const c = cleanText(body.content, MAX_CONTENT_CHARS + 1);
          if (!c) return res.status(400).json({ error: 'Content cannot be empty.' });
          if (c.length > MAX_CONTENT_CHARS) return res.status(400).json({ error: 'Content is too long.' });
          if (await phiBlocked(body, c, body.title)) return;
          add('content', c);
        }
      } else if (Object.keys(body).some((k) => k !== 'status' && k !== 'phi_confirmed')) {
        return res.status(403).json({ error: 'The API key can only change a material\'s status.' });
      }
      if (!sets.length) return res.status(400).json({ error: 'Nothing to update.' });
      vals.push(id);
      const { rows } = await pool.query(
        `UPDATE training_materials SET ${sets.join(', ')}, updated_at = now()
          WHERE id = $${vals.length} RETURNING ${LIST_COLUMNS}`,
        vals
      );
      if (!rows.length) return res.status(404).json({ error: 'Material not found.' });
      return res.status(200).json({ material: rows[0] });
    }

    if (req.method === 'DELETE') {
      if (role !== 'admin') return res.status(403).json({ error: 'Only an admin can delete materials.' });
      if (!id) return res.status(400).json({ error: 'id is required.' });
      const { rows: del } = await pool.query('DELETE FROM training_materials WHERE id = $1 RETURNING title', [id]);
      if (!del.length) return res.status(404).json({ error: 'Material not found.' });
      await audit(user, 'material.delete', del[0].title);
      return res.status(200).json({ ok: true });
    }

    res.setHeader('Allow', 'GET, POST, PUT, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  });
}
