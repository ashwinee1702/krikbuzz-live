import { tokenIdentity } from '../lib/jwt.js';
import { prisma } from '../lib/prisma.js';

/** True if this session was logged out, or the password has changed since the token was issued. */
export async function isTokenRevoked(token) {
  const { jti, userId, version } = tokenIdentity(token);
  if (jti && (await prisma.revokedToken.findUnique({ where: { jti } }))) return true;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { tokenVersion: true } });
  return Boolean(user) && user.tokenVersion !== version;
}
/** Ends this session only. Idempotent; also prunes rows that no longer matter. */
export async function revokeToken(token) {
  const { jti, expiresAt } = tokenIdentity(token);
  if (!jti) return;
  // ON CONFLICT DO NOTHING: two concurrent logouts of one token must both succeed (upsert with an empty update can race).
  await prisma.revokedToken.createMany({ data: [{ jti, expiresAt }], skipDuplicates: true });
  await prisma.revokedToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });
}
