// Vercel Routing Middleware: every page except the login page needs a valid session cookie.
// The cookie is signed by api/_lib.js (signSession); this only checks the signature and expiry,
// the API routes additionally check the account in the database on every request.

export const config = {
  matcher: ['/((?!api/|login\\.html|favicon\\.ico).*)'],
};

const COOKIE = 'mn_session';
const enc = new TextEncoder();

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function readCookie(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

async function validSession(token) {
  if (!token || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  const secret = process.env.SESSION_SECRET || process.env.DATABASE_URL || '';
  if (!secret) return false;
  const keyBytes = await crypto.subtle.digest('SHA-256', enc.encode('mn-session:' + secret));
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  let ok = false;
  try { ok = await crypto.subtle.verify('HMAC', key, b64urlToBytes(sig), enc.encode(payload)); } catch { return false; }
  if (!ok) return false;
  try {
    const data = JSON.parse(new TextDecoder().decode(b64urlToBytes(payload)));
    return typeof data.exp === 'number' && data.exp > Date.now() / 1000;
  } catch { return false; }
}

export default async function middleware(request) {
  if (await validSession(readCookie(request, COOKIE))) {
    return new Response(null, { headers: { 'x-middleware-next': '1' } }); // continue to the page
  }
  const url = new URL(request.url);
  const login = new URL('/login.html', url);
  if (url.pathname !== '/' || url.search) login.searchParams.set('next', url.pathname + url.search);
  return new Response(null, { status: 302, headers: { Location: login.toString(), 'Cache-Control': 'no-store' } });
}
