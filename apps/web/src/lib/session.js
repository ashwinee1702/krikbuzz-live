import { API_URL } from './config';

export const COOKIE = 'kb_session';

export function readSession(value) {
  try {
    const s = JSON.parse(value);
    const { exp } = JSON.parse(Buffer.from(s.token.split('.')[1], 'base64url').toString());
    return exp * 1000 > Date.now() ? { ...s, exp } : null;
  } catch {
    return null;
  }
}

const options = (maxAge) => ({
  httpOnly: true, sameSite: 'lax', path: '/', maxAge,
  secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
});
const apiUrl = () => process.env.API_INTERNAL_URL ?? API_URL;
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (status, code, message) => reply({ error: { code, message } }, status);
const sameOrigin = (req) => {
  const origin = req.headers.get('origin');
  // "null" and other unparsable origins are refused instead of throwing a 500.
  return !origin || (URL.canParse(origin) && new URL(origin).host === req.headers.get('host'));
};

async function upstream(req, path, { token, method, body }) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const ip = req.headers.get('x-forwarded-for');
  if (ip && process.env.WEB_TRUST_PROXY === 'true') headers['X-Forwarded-For'] = ip;
  try {
    const res = await fetch(`${apiUrl()}${path}`, { method, body, headers, cache: 'no-store', signal: AbortSignal.timeout(30_000) }); // above the Gemini total timeout
    return { status: res.status, data: await res.json() };
  } catch {
    return { status: 502, data: { error: { code: 'API_UNREACHABLE', message: 'The match server is unreachable.' } } };
  }
}

/** Login or signup; the JWT goes into an HTTP-only cookie and never reaches page scripts. */
export async function signIn(req, jar) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'Cross-site request refused.');
  const { mode, ...body } = await req.json().catch(() => ({}));
  if (mode !== 'login' && mode !== 'signup') return fail(400, 'BAD_REQUEST', 'Unknown action.');
  const { status, data } = await upstream(req, `/api/auth/${mode}`, { method: 'POST', body: JSON.stringify(body) });
  if (!data.token) return reply(data, status);
  const { exp } = JSON.parse(Buffer.from(data.token.split('.')[1], 'base64url').toString());
  jar.set(COOKIE, JSON.stringify({ token: data.token, user: data.user }), options(exp - Math.floor(Date.now() / 1000)));
  return reply({ user: data.user });
}

/** The API ends all sessions and returns a new token, which replaces this browser's cookie. */
export async function changePassword(req, jar) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'Cross-site request refused.');
  const current = readSession(jar.get(COOKIE)?.value);
  if (!current) return fail(401, 'UNAUTHORIZED', 'Please log in again.');
  const { status, data } = await upstream(req, '/api/auth/password', { token: current.token, method: 'POST', body: await req.text() });
  if (status === 401) jar.delete(COOKIE);
  if (!data.token) return reply(data, status);
  const { exp } = JSON.parse(Buffer.from(data.token.split('.')[1], 'base64url').toString());
  jar.set(COOKIE, JSON.stringify({ token: data.token, user: data.user }), options(exp - Math.floor(Date.now() / 1000)));
  return reply({ ok: true });
}

export async function signOut(req, jar) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'Cross-site request refused.');
  const token = readSession(jar.get?.(COOKIE)?.value)?.token;
  jar.delete(COOKIE);
  if (!token) return reply({ ok: true });
  // The API answers 204 with no body, so this does not go through upstream().
  const revoked = await fetch(`${apiUrl()}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(3000) })
    .then((r) => r.ok || r.status === 401, () => false);
  return reply({ ok: true, revoked });
}

/** Forwards only match endpoints, adding the token from the cookie. The API enforces roles. */
export async function proxy(req, jar, parts) {
  if (req.method !== 'GET' && !sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'Cross-site request refused.');
  const [id, action, ...rest] = parts;
  if (id === 'me' && !rest.length && req.method === 'GET' && ['stats', 'predictions'].includes(action)) {
    const mine = readSession(jar.get(COOKIE)?.value);
    if (!mine) return fail(401, 'UNAUTHORIZED', 'Please log in again.');
    const page = Number(new URL(req.url).searchParams.get('page')) || 1;
    const out = await upstream(req, `/api/me/${action}?page=${page}`, { token: mine.token, method: 'GET' });
    if (out.status === 401) jar.delete(COOKIE);
    return reply(out.data, out.status);
  }
  if (rest.length || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || !['predictions', 'chat', 'simulate'].includes(action))
    return fail(404, 'NOT_FOUND', 'Not found.');
  const session = readSession(jar.get(COOKIE)?.value);
  if (!session) return fail(401, 'UNAUTHORIZED', 'Please log in again.');
  const { status, data } = await upstream(req, `/api/matches/${id}/${action}`, {
    token: session.token, method: req.method, body: req.method === 'GET' ? undefined : await req.text(),
  });
  if (status === 401) jar.delete(COOKIE);
  return reply(data, status);
}
