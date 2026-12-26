import { API_URL } from './config';

async function send(url, body, method) {
  const res = await fetch(url, {
    method: method ?? (body ? 'POST' : 'GET'),
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body && JSON.stringify(body),
    cache: 'no-store',
  }).catch(() => { throw new Error('Network error. Check your connection.'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error?.message ?? 'Request failed.'), { status: res.status });
  return data;
}

export const publicApi = (path, body) => send(`${API_URL}/api/matches${path}`, body);
export const session = (body, method) => send('/api/session', body, method);
export async function privateApi(path, body) {
  try {
    return await send(`/api/backend/${path}`, body);
  } catch (err) {
    if (err.status === 401) window.location.assign('/login?expired=1');
    throw err;
  }
}
