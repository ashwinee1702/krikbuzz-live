import { API_URL } from './config';

export class ApiError extends Error {
  status;
  code;
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(path, init) {
  const res = await fetch(`${(typeof window === 'undefined' && process.env.API_INTERNAL_URL) || API_URL}${path}`, { ...init, cache: 'no-store' });
  if (!res.ok) {
    const body = (await res.json().catch(() => null));
    throw new ApiError(res.status, body?.error?.code ?? 'UNKNOWN', body?.error?.message ?? res.statusText);
  }
  return (await res.json());
}

export const getMatches = () => request('/api/matches');
