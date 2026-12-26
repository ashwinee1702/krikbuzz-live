// DB-free: JWT verification and role enforcement, exercised with plain req/res/next objects.
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { JWT_ISSUER, signAccessToken, verifyAccessToken } from '../src/lib/jwt.js';
import { requireAdmin, requireAuth } from '../src/middleware/auth.js';

const secret = process.env.JWT_SECRET;
const now = () => Math.floor(Date.now() / 1000);

/** Runs a middleware and resolves with whatever it passed to next(). */
function run(mw, authorization) {
  const req = { headers: authorization ? { authorization } : {} };
  return new Promise((resolve) => mw(req, {}, (err) => resolve({ err, req })));
}
const bearer = (t) => `Bearer ${t}`;

describe('verifyAccessToken', () => {
  it('accepts a freshly signed token and returns id and role', () => {
    const token = signAccessToken({ id: 'user-1', role: 'FAN' });
    expect(verifyAccessToken(token)).toEqual({ id: 'user-1', role: 'FAN' });
  });

  it('rejects an expired token with TOKEN_EXPIRED', () => {
    const token = jwt.sign({ role: 'FAN', iat: now() - 7200 }, secret, {
      algorithm: 'HS256', subject: 'u', issuer: JWT_ISSUER, expiresIn: 60,
    });
    expect(() => verifyAccessToken(token)).toThrow(/expired/i);
    try { verifyAccessToken(token); } catch (e) { expect(e.code).toBe('TOKEN_EXPIRED'); expect(e.status).toBe(401); }
  });

  it('rejects a token signed with a different secret', () => {
    const token = jwt.sign({ role: 'ADMIN' }, 'x'.repeat(40), { subject: 'u', issuer: JWT_ISSUER, expiresIn: 60 });
    try { verifyAccessToken(token); throw new Error('should not verify'); } catch (e) { expect(e.code).toBe('INVALID_TOKEN'); }
  });

  it('rejects a tampered payload', () => {
    const [h, p, s] = signAccessToken({ id: 'u', role: 'FAN' }).split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), role: 'ADMIN' })).toString('base64url');
    try { verifyAccessToken(`${h}.${forged}.${s}`); throw new Error('should not verify'); } catch (e) { expect(e.code).toBe('INVALID_TOKEN'); }
  });

  it('rejects an unsigned (alg: none) token', () => {
    const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const token = `${enc({ alg: 'none', typ: 'JWT' })}.${enc({ sub: 'u', role: 'ADMIN', iss: JWT_ISSUER, exp: now() + 60 })}.`;
    try { verifyAccessToken(token); throw new Error('should not verify'); } catch (e) { expect(e.code).toBe('INVALID_TOKEN'); }
  });

  it('rejects a token from another issuer and one with an unknown role', () => {
    const other = jwt.sign({ role: 'FAN' }, secret, { subject: 'u', issuer: 'someone-else', expiresIn: 60 });
    const badRole = jwt.sign({ role: 'SUPERUSER' }, secret, { subject: 'u', issuer: JWT_ISSUER, expiresIn: 60 });
    for (const t of [other, badRole]) {
      try { verifyAccessToken(t); throw new Error('should not verify'); } catch (e) { expect(e.code).toBe('INVALID_TOKEN'); }
    }
  });
});

describe('requireAuth', () => {
  it('rejects a missing or malformed Authorization header with 401', async () => {
    for (const header of [undefined, 'Token abc', 'Bearer', 'Basic Zm9vOmJhcg==']) {
      const { err } = await run(requireAuth, header);
      expect(err.status).toBe(401);
      expect(err.code).toBe('UNAUTHORIZED');
    }
  });

  it('sets req.user for a valid token', async () => {
    const { err, req } = await run(requireAuth, bearer(signAccessToken({ id: 'u1', role: 'FAN' })));
    expect(err).toBe(undefined);
    expect(req.user).toEqual({ id: 'u1', role: 'FAN' });
  });
});

describe('requireAdmin', () => {
  it('rejects a FAN token with 403 (no database needed)', async () => {
    const { err } = await run(requireAdmin, bearer(signAccessToken({ id: 'u1', role: 'FAN' })));
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
  });

  it('rejects a request with no token with 401, not 403', async () => {
    const { err } = await run(requireAdmin, undefined);
    expect(err.status).toBe(401);
  });

  it('rejects an expired admin token with 401', async () => {
    const token = jwt.sign({ role: 'ADMIN', iat: now() - 7200 }, secret, {
      algorithm: 'HS256', subject: 'a', issuer: JWT_ISSUER, expiresIn: 60,
    });
    const { err } = await run(requireAdmin, bearer(token));
    expect(err.status).toBe(401);
    expect(err.code).toBe('TOKEN_EXPIRED');
  });
});
