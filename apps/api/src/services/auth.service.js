import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { isAbusiveName } from '../ai/features.js';
import { env } from '../config/env.js';
import { AppError, conflict } from '../lib/errors.js';
import { signAccessToken } from '../lib/jwt.js';
import { prisma } from '../lib/prisma.js';

// Compared against when the email is unknown, so login timing does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', env.BCRYPT_COST);

/** Public user shape. passwordHash is never included. */
const toDto = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role });

/**
 * Creates a FAN account. The data object is built field by field: role is never read from the
 * request, so clients cannot choose their role (mass-assignment safe).
 */
export async function signup({ email, password, name }) {
  if (isAbusiveName(name)) throw new AppError(422, 'NAME_REJECTED', 'Please choose a different display name.');
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_COST);
  try {
    const user = await prisma.user.create({ data: { email, name, passwordHash, role: 'FAN' } });
    return { user: toDto(user), token: signAccessToken(user) };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('ACCOUNT_EXISTS', 'An account with this email already exists');
    }
    throw err;
  }
}

export async function login({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  return { user: toDto(user), token: signAccessToken(user) };
}

/**
 * Verifies the current password, stores the new one and ends every other session by raising
 * tokenVersion. Returns a fresh token so the caller stays signed in.
 */
export async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(401, 'UNAUTHORIZED', 'Please log in again.');
  // Not 401: the session is fine, only the typed password is wrong.
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new AppError(400, 'WRONG_PASSWORD', 'Your current password is incorrect.');
  }
  const passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_COST);
  // Compare-and-set on the old hash, so two concurrent changes cannot both succeed.
  const { count } = await prisma.user.updateMany({
    where: { id: userId, passwordHash: user.passwordHash },
    data: { passwordHash, tokenVersion: { increment: 1 } },
  });
  if (!count) throw conflict('PASSWORD_CHANGED', 'Your password was just changed elsewhere. Please log in again.');
  const fresh = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  return { user: toDto(fresh), token: signAccessToken(fresh) };
}
