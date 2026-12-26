import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';

/** Sets a password without knowing the old one. Used only by the operator script. */
export async function setPassword(email, password) {
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_COST);
  const { count } = await prisma.user.updateMany({
    where: { email: email.trim().toLowerCase() },
    data: { passwordHash, tokenVersion: { increment: 1 } },
  });
  if (!count) throw new Error('No account with that email.');
}
