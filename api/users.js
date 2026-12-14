// User management (admins only).
//
//   GET    /api/users            list users
//   POST   /api/users            create  { username, full_name, role, password }  — password is temporary
//   PUT    /api/users?id=5       update  { full_name?, role?, active?, password? } — a new password is temporary
//   DELETE /api/users?id=5       delete (their past quiz results are kept, under their name)

import {
  pool, getAuth, parseBody, parseId, cleanLine, withErrors, hashPassword, passwordProblem, PUBLIC_USER_COLUMNS, audit,
} from './_lib.js';

const ROLES = ['admin', 'staff'];
const LIST_COLUMNS = `${PUBLIC_USER_COLUMNS}, locked_until,
  (SELECT count(*)::int FROM quiz_results r WHERE r.user_id = users.id) AS result_count`;

function normalizeUsername(v) { return cleanLine(v, 60).toLowerCase(); }

async function otherActiveAdmins(id) {
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND active AND id <> $1`, [id]
  );
  return rows[0].n;
}

export default function handler(req, res) {
  return withErrors(req, res, async () => {
    const { role, user: me } = await getAuth(req);
    if (!role || role === 'pending') return res.status(401).json({ error: 'Please sign in.' });
    if (role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
    const id = req.query?.id !== undefined ? parseId(req.query.id) : undefined;
    if (id === null) return res.status(400).json({ error: 'Invalid id.' });

    if (req.method === 'GET' && req.query?.view === 'audit') { // the admin activity log
      const { rows } = await pool.query('SELECT id, at, actor_name, action, details FROM audit_log ORDER BY at DESC, id DESC LIMIT 300');
      return res.status(200).json({ log: rows });
    }
    if (req.method === 'GET') {
      const { rows } = await pool.query(`SELECT ${LIST_COLUMNS} FROM users ORDER BY role, full_name, id`);
      return res.status(200).json({ users: rows });
    }

    const body = req.method === 'DELETE' ? {} : parseBody(req);
    if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });

    if (req.method === 'POST') {
      const username = normalizeUsername(body.username);
      const fullName = cleanLine(body.full_name, 120);
      const newRole = ROLES.includes(body.role) ? body.role : 'staff';
      if (!/^[a-z0-9._-]{3,40}$/.test(username)) return res.status(400).json({ error: 'Username: 3–40 characters, letters, numbers, dot, dash or underscore.' });
      if (!fullName) return res.status(400).json({ error: 'Full name is required.' });
      const problem = passwordProblem(body.password, username);
      if (problem) return res.status(400).json({ error: 'Temporary password: ' + problem });
      try {
        const { rows } = await pool.query(
          `INSERT INTO users (username, full_name, role, password_hash, must_change_pw)
           VALUES ($1, $2, $3, $4, true) RETURNING ${PUBLIC_USER_COLUMNS}`,
          [username, fullName, newRole, hashPassword(body.password)]
        );
        await audit(me, 'user.create', `${fullName} (${username}), role ${newRole}`);
        return res.status(201).json({ user: rows[0] });
      } catch (err) {
        if (err.code === '23505') return res.status(409).json({ error: `The username “${username}” is already taken.` });
        throw err;
      }
    }

    if (!id) return res.status(400).json({ error: 'id is required.' });
    const { rows: found } = await pool.query('SELECT id, role, active, username, full_name FROM users WHERE id = $1', [id]);
    const target = found[0];
    if (!target) return res.status(404).json({ error: 'User not found.' });
    const isSelf = me && String(me.id) === String(id);

    if (req.method === 'PUT') {
      const sets = [];
      const vals = [];
      const add = (expr, val) => { vals.push(val); sets.push(expr.replace('?', `$${vals.length}`)); };
      let logout = false;

      if (body.full_name !== undefined) {
        const n = cleanLine(body.full_name, 120);
        if (!n) return res.status(400).json({ error: 'Full name cannot be empty.' });
        add('full_name = ?', n);
      }
      const losingAdmin = (body.role !== undefined && body.role !== 'admin' && target.role === 'admin') ||
                          (body.active === false && target.role === 'admin' && target.active);
      if (losingAdmin) {
        if (isSelf) return res.status(400).json({ error: 'You cannot remove your own admin access or deactivate yourself.' });
        if (!(await otherActiveAdmins(id))) return res.status(400).json({ error: 'There must always be at least one active admin.' });
      }
      if (body.role !== undefined) {
        if (!ROLES.includes(body.role)) return res.status(400).json({ error: 'Invalid role.' });
        add('role = ?', body.role);
        logout = logout || body.role !== target.role;
      }
      if (body.active !== undefined) {
        if (isSelf && body.active === false) return res.status(400).json({ error: 'You cannot deactivate yourself.' });
        add('active = ?', Boolean(body.active));
        logout = logout || !body.active;
      }
      if (body.password !== undefined) {
        const problem = passwordProblem(body.password, target.username);
        if (problem) return res.status(400).json({ error: 'Temporary password: ' + problem });
        add('password_hash = ?', hashPassword(body.password));
        sets.push('must_change_pw = true', 'failed_logins = 0', 'locked_until = NULL');
        logout = true;
      }
      if (!sets.length) return res.status(400).json({ error: 'Nothing to update.' });
      if (logout && !isSelf) sets.push('session_version = session_version + 1'); // signs them out everywhere
      vals.push(id);
      const { rows } = await pool.query(
        `UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $${vals.length} RETURNING ${LIST_COLUMNS}`,
        vals
      );
      const changed = [body.full_name !== undefined && 'name', body.role !== undefined && `role → ${body.role}`,
        body.active !== undefined && (body.active ? 'activated' : 'deactivated'), body.password !== undefined && 'password reset'].filter(Boolean);
      await audit(me, 'user.update', `${target.full_name} (${target.username}): ${changed.join(', ')}`);
      return res.status(200).json({ user: rows[0] });
    }

    if (req.method === 'DELETE') {
      if (isSelf) return res.status(400).json({ error: 'You cannot delete your own account.' });
      if (target.role === 'admin' && target.active && !(await otherActiveAdmins(id))) {
        return res.status(400).json({ error: 'There must always be at least one active admin.' });
      }
      await pool.query('DELETE FROM users WHERE id = $1', [id]);
      await audit(me, 'user.delete', `${target.full_name} (${target.username})`);
      return res.status(200).json({ ok: true });
    }

    res.setHeader('Allow', 'GET, POST, PUT, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  });
}
