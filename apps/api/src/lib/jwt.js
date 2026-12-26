import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError, unauthorized } from './errors.js';

export const JWT_ISSUER = 'krikbuzz-live';
const ROLES = new Set(['FAN', 'ADMIN']);

/** Signs an access token. The role claim is informational: admin routes re-check the database. */
export function signAccessToken(user) {
  return jwt.sign({ role: user.role, v: user.tokenVersion ?? 0 }, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: user.id,
    jwtid: randomUUID(),
    issuer: JWT_ISSUER,
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

/**
 * Verifies signature (HS256 only, so "alg: none" and key-confusion attacks fail), expiry and
 * issuer. Returns { id, role } or throws a 401 AppError (TOKEN_EXPIRED / INVALID_TOKEN).
 */
export function verifyAccessToken(token) {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'], issuer: JWT_ISSUER });
    if (typeof payload === 'string' || typeof payload.sub !== 'string' || !ROLES.has(payload.role)) {
      throw unauthorized('Invalid token', 'INVALID_TOKEN');
    }
    return { id: payload.sub, role: payload.role };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof jwt.TokenExpiredError) throw unauthorized('Token expired', 'TOKEN_EXPIRED');
    throw unauthorized('Invalid token', 'INVALID_TOKEN');
  }
}

/** Claims of an already verified token. Older tokens may have no jti or version. */
export function tokenIdentity(token) {
  const { jti, exp, sub, v } = jwt.decode(token);
  return { jti, expiresAt: new Date(exp * 1000), userId: sub, version: v ?? 0 };
}
