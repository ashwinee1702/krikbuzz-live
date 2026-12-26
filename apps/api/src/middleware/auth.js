import { forbidden, unauthorized } from '../lib/errors.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { prisma } from '../lib/prisma.js';

let isRevoked = null;
/** Wired by createApp. A failing lookup rejects the request (fail closed). */
export const setRevocationCheck = (fn) => { isRevoked = fn; };

/** Requires a valid, unrevoked Bearer token and sets req.user = { id, role }. */
export const requireAuth = (req, _res, next) => {
  let token;
  try {
    token = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw unauthorized();
    req.user = verifyAccessToken(token);
  } catch (err) {
    return next(err);
  }
  if (!isRevoked) return next();
  return Promise.resolve()
    .then(() => isRevoked(token))
    .then((revoked) => next(revoked ? unauthorized('Session ended', 'TOKEN_REVOKED') : undefined), next);
};

/**
 * Admin-only guard. A non-admin token is rejected immediately; an ADMIN token is re-checked
 * against the database, so demoting or deleting an admin takes effect at once rather than
 * when their token expires. Roles supplied by clients are never trusted.
 */
export const requireAdmin = (req, res, next) => {
  requireAuth(req, res, (err) => {
    if (err) return next(err);
    if (req.user.role !== 'ADMIN') return next(forbidden('Admin role required'));
    prisma.user
      .findUnique({ where: { id: req.user.id }, select: { role: true } })
      .then((u) => (u?.role === 'ADMIN' ? next() : next(forbidden('Admin role required'))))
      .catch(next);
  });
};
