// DB-free. Kept in its own file so the limiter state is isolated from other tests.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let srv;
beforeAll(async () => {
  process.env.AUTH_RATE_LIMIT_MAX = '3'; // must be set before the app module is first imported
  const { startServer } = await import('./helpers/server.js');
  srv = await startServer();
});
afterAll(async () => { await srv.close(); });

describe('login rate limiting', () => {
  it('answers 429 RATE_LIMITED after too many failed attempts from one IP', async () => {
    // invalid bodies fail validation (400) before any database access, and still count as failures
    const statuses = [];
    for (let i = 0; i < 5; i++) {
      statuses.push((await srv.request('POST', '/api/auth/login', { body: { email: 'bad' } })).status);
    }
    expect(statuses.slice(0, 3)).toEqual([400, 400, 400]);
    expect(statuses.slice(3)).toEqual([429, 429]);
    const r = await srv.request('POST', '/api/auth/login', { body: { email: 'bad' } });
    expect(r.json.error.code).toBe('RATE_LIMITED');
  });
});
