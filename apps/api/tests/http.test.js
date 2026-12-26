// DB-free HTTP tests against the real Express app (no database is touched by these routes).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from './helpers/server.js';

let srv;
beforeAll(async () => { srv = await startServer(); });
afterAll(async () => { await srv.close(); });

describe('GET /api/health', () => {
  it('returns exactly { status: "ok" }', async () => {
    const r = await srv.request('GET', '/api/health');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ status: 'ok' });
  });
});

describe('error handling', () => {
  it('returns a JSON 404 for unknown routes', async () => {
    const r = await srv.request('GET', '/api/nope');
    expect(r.status).toBe(404);
    expect(r.json.error.code).toBe('NOT_FOUND');
  });

  it('returns 400 INVALID_JSON for malformed JSON', async () => {
    const r = await srv.request('POST', '/api/auth/login', { raw: '{not json' });
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe('INVALID_JSON');
  });

  it('returns 413 for oversized bodies', async () => {
    const r = await srv.request('POST', '/api/auth/login', { body: { email: 'a@b.co', password: 'x'.repeat(40_000) } });
    expect(r.status).toBe(413);
    expect(r.json.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('never leaks stack traces or secrets in error bodies', async () => {
    const r = await srv.request('POST', '/api/auth/signup', { body: { email: 'bad' } });
    expect(r.text).not.toMatch(/\n\s+at /);
    expect(r.text).not.toContain('node_modules');
    expect(r.text).not.toContain(process.env.JWT_SECRET);
  });
});

describe('request validation (runs before any database access)', () => {
  const valid = { email: 'fan@example.com', password: 'securepassword', name: 'Cricket Fan' };

  it('rejects signup with missing or invalid fields (400 VALIDATION_ERROR)', async () => {
    for (const body of [{}, { ...valid, email: 'nope' }, { ...valid, password: 'short' }, { ...valid, name: '' }]) {
      const r = await srv.request('POST', '/api/auth/signup', { body });
      expect(r.status).toBe(400);
      expect(r.json.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('rejects signup that tries to choose a role', async () => {
    const r = await srv.request('POST', '/api/auth/signup', { body: { ...valid, role: 'ADMIN' } });
    expect(r.status).toBe(400);
  });

  it('rejects malformed ids and query values on the balls endpoint', async () => {
    expect((await srv.request('GET', '/api/matches/bad%20id/balls')).status).toBe(400);
    expect((await srv.request('GET', '/api/matches/demo/balls?since=-1')).status).toBe(400);
    expect((await srv.request('GET', '/api/matches/demo/balls?since=abc')).status).toBe(400);
    expect((await srv.request('GET', '/api/matches/demo/balls?limit=5000')).status).toBe(400);
  });
});

describe('authorization on protected routes (checked before the database)', () => {
  it('refuses anonymous chat and simulate, whatever IP is claimed', async () => {
    for (const path of ['chat', 'simulate']) {
      const r = await srv.request('POST', `/api/matches/demo/${path}`, { body: { text: 'hi' }, headers: { 'X-Forwarded-For': '127.0.0.1' } });
      expect(r.status).toBe(401);
    }
  });

  it('requires a token for predictions, chat and simulate', async () => {
    const body = { innings: 1, over: 3, bucket: '0-5' };
    expect((await srv.request('POST', '/api/matches/demo/predictions', { body })).status).toBe(401);
    expect((await srv.request('POST', '/api/matches/demo/chat', { body: { text: 'hi' } })).status).toBe(401);
    expect((await srv.request('POST', '/api/matches/demo/simulate', { body: {} })).status).toBe(401);
  });

  it('rejects garbage tokens with 401 INVALID_TOKEN', async () => {
    const r = await srv.request('POST', '/api/matches/demo/simulate', { body: {}, token: 'garbage' });
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe('INVALID_TOKEN');
  });
});

describe('CORS', () => {
  it('echoes the allowed origin and omits CORS headers for others', async () => {
    const ok = await srv.request('GET', '/api/health', { headers: { Origin: 'http://localhost:3000' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    const bad = await srv.request('GET', '/api/health', { headers: { Origin: 'http://evil.example' } });
    expect(bad.headers.get('access-control-allow-origin')).toBe(null);
  });
});
