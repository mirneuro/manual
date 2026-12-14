// Sign-in API.
//
//   GET  /api/auth?action=status            { needsSetup } — true until the first admin account exists
//   POST /api/auth?action=setup             create the first admin  { master_password, username, full_name, password }
//   POST /api/auth?action=login             { username, password }  → sets the session cookie
//   POST /api/auth?action=logout            ends the session (on the server too) and clears the cookie
//
// Failed sign-ins are limited per network address (not by locking the account, which would let anyone
// lock someone else out): 5 wrong passwords for one username, or 20 in total, from the same address
// within 15 minutes, and that address has to wait.
//   GET  /api/auth?action=me                the signed-in user
//   POST /api/auth?action=change-password   { current_password, new_password }

import crypto from 'node:crypto';
import {
  pool, parseBody, cleanLine, withErrors, hashPassword, verifyPassword, passwordProblem,
  signSession, sessionCookie, clearSessionCookie, getSessionUser, PUBLIC_USER_COLUMNS, clientIp,
} from './_lib.js';

const MAX_FAILED_PER_USER = 5;   // per username, from one address
const MAX_FAILED_PER_IP = 20;    // all usernames, from one address
const WINDOW_MINUTES = 15;

async function tooManyFailures(ip, username) {
  const { rows } = await pool.query(
    `SELECT count(*)::int AS all_n, count(*) FILTER (WHERE username = $2)::int AS user_n
       FROM login_failures WHERE ip = $1 AND at > now() - interval '${WINDOW_MINUTES} minutes'`, [ip, username]);
  return rows[0].all_n >= MAX_FAILED_PER_IP || rows[0].user_n >= MAX_FAILED_PER_USER;
}
async function recordFailure(ip, username) {
  await pool.query('INSERT INTO login_failures (ip, username) VALUES ($1, $2)', [ip, username]);
  await pool.query(`DELETE FROM login_failures WHERE at < now() - interval '1 day'`);
}
const WAIT_MSG = `Too many failed attempts. Please wait ${WINDOW_MINUTES} minutes and try again, or ask an admin to reset your password.`;
// Used to spend the same time on unknown usernames as on wrong passwords.
const DUMMY_HASH = hashPassword(crypto.randomBytes(12).toString('hex'));

function normalizeUsername(v) { return cleanLine(v, 60).toLowerCase(); }

function publicUser(u) {
  return { id: u.id, username: u.username, full_name: u.full_name, role: u.role, must_change_pw: u.must_change_pw };
}

function masterOk(given) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof given !== 'string' || !given) return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

async function userCount() {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM users');
  return rows[0].n;
}

export default function handler(req, res) {
  return withErrors(req, res, async () => {
    const action = req.query?.action;

    if (action === 'status' && req.method === 'GET') {
      return res.status(200).json({ needsSetup: (await userCount()) === 0 });
    }

    if (action === 'me' && req.method === 'GET') {
      const user = await getSessionUser(req);
      if (!user) return res.status(401).json({ error: 'Not signed in.' });
      return res.status(200).json({ user: publicUser(user) });
    }

    if (action === 'logout' && req.method === 'POST') {
      // End the session on the server as well, so a copied cookie stops working (signs out every device).
      const user = await getSessionUser(req);
      if (user) await pool.query('UPDATE users SET session_version = session_version + 1 WHERE id = $1', [user.id]);
      res.setHeader('Set-Cookie', clearSessionCookie(req));
      return res.status(200).json({ ok: true });
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
    const body = parseBody(req);
    if (!body) return res.status(400).json({ error: 'Invalid JSON body.' });

    if (action === 'setup') {
      if ((await userCount()) > 0) return res.status(409).json({ error: 'Setup is already done. Please sign in.' });
      if (!masterOk(body.master_password)) return res.status(401).json({ error: 'The master admin password is incorrect.' });
      const username = normalizeUsername(body.username);
      const fullName = cleanLine(body.full_name, 120);
      if (!/^[a-z0-9._-]{3,40}$/.test(username)) return res.status(400).json({ error: 'Username: 3–40 characters, letters, numbers, dot, dash or underscore.' });
      if (!fullName) return res.status(400).json({ error: 'Full name is required.' });
      const problem = passwordProblem(body.password, username);
      if (problem) return res.status(400).json({ error: problem });
      const { rows } = await pool.query(
        `INSERT INTO users (username, full_name, role, password_hash, must_change_pw, last_login_at)
         VALUES ($1, $2, 'admin', $3, false, now()) RETURNING ${PUBLIC_USER_COLUMNS}, session_version`,
        [username, fullName, hashPassword(body.password)]
      );
      res.setHeader('Set-Cookie', sessionCookie(req, signSession(rows[0])));
      return res.status(201).json({ user: publicUser(rows[0]) });
    }

    if (action === 'login') {
      const username = normalizeUsername(body.username);
      const password = String(body.password ?? '');
      if (!username || !password) return res.status(400).json({ error: 'Enter your username and password.' });
      const ip = clientIp(req);
      if (await tooManyFailures(ip, username)) return res.status(429).json({ error: WAIT_MSG });
      const { rows } = await pool.query(
        `SELECT ${PUBLIC_USER_COLUMNS}, session_version, password_hash, failed_logins, locked_until
           FROM users WHERE username = $1`, [username]
      );
      const u = rows[0];
      if (!u) {
        verifyPassword(password, DUMMY_HASH);
        await recordFailure(ip, username);
        return res.status(401).json({ error: 'Incorrect username or password.' });
      }
      if (!verifyPassword(password, u.password_hash)) {
        await recordFailure(ip, username);
        return res.status(401).json({ error: 'Incorrect username or password.' });
      }
      if (!u.active) return res.status(403).json({ error: 'This account is deactivated. Please contact an admin.' });
      await pool.query('DELETE FROM login_failures WHERE ip = $1 AND username = $2', [ip, username]);
      await pool.query('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [u.id]);
      res.setHeader('Set-Cookie', sessionCookie(req, signSession(u)));
      return res.status(200).json({ user: publicUser(u) });
    }

    if (action === 'change-password') {
      const user = await getSessionUser(req);
      if (!user) return res.status(401).json({ error: 'Your session expired. Please sign in again.' });
      const ip = clientIp(req);
      if (await tooManyFailures(ip, user.username)) return res.status(429).json({ error: WAIT_MSG });
      const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
      if (!verifyPassword(String(body.current_password ?? ''), rows[0].password_hash)) {
        await recordFailure(ip, user.username);
        return res.status(400).json({ error: 'Your current password is incorrect.' });
      }
      const problem = passwordProblem(body.new_password, user.username);
      if (problem) return res.status(400).json({ error: problem });
      if (body.new_password === body.current_password) return res.status(400).json({ error: 'Choose a password different from the current one.' });
      const upd = await pool.query(
        `UPDATE users SET password_hash = $2, must_change_pw = false, session_version = session_version + 1,
                updated_at = now() WHERE id = $1 RETURNING ${PUBLIC_USER_COLUMNS}, session_version`,
        [user.id, hashPassword(body.new_password)]
      );
      res.setHeader('Set-Cookie', sessionCookie(req, signSession(upd.rows[0])));
      return res.status(200).json({ user: publicUser(upd.rows[0]) });
    }

    return res.status(400).json({ error: 'Unknown action.' });
  });
}
