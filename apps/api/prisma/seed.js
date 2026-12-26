// Seeds: the "demo" match (with its initial simulator state) and, optionally, a development
// admin account whose credentials come ONLY from environment variables.
//
//   ADMIN_EMAIL, ADMIN_PASSWORD (min 12 chars), ADMIN_NAME (optional)
//
// There is no default admin. If the variables are absent, no admin is created. In production
// the admin is skipped unless ALLOW_ADMIN_SEED_IN_PRODUCTION=true. An existing account is never
// modified, and the password is never printed.
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';
import { ensureDemoMatch } from '../src/services/match.service.js';

const adminSchema = z.object({
  ADMIN_EMAIL: z.string().trim().toLowerCase().email().max(254),
  ADMIN_PASSWORD: z.string().min(12, 'ADMIN_PASSWORD must be at least 12 characters').max(72),
  ADMIN_NAME: z.string().trim().min(1).max(60).default('Administrator'),
});

async function seedAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL && !ADMIN_PASSWORD) {
    console.log('Admin: ADMIN_EMAIL / ADMIN_PASSWORD not set, no admin account created.');
    return;
  }
  if (env.NODE_ENV === 'production' && process.env.ALLOW_ADMIN_SEED_IN_PRODUCTION !== 'true') {
    console.log('Admin: skipped in production (set ALLOW_ADMIN_SEED_IN_PRODUCTION=true to override).');
    return;
  }
  const parsed = adminSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Admin: invalid ADMIN_* configuration:', JSON.stringify(parsed.error.flatten().fieldErrors));
    process.exit(1);
  }
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password, ADMIN_NAME: name } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Admin: ${email} already exists (role ${existing.role}); left unchanged.`);
    return;
  }
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_COST);
  await prisma.user.create({ data: { email, name, passwordHash, role: 'ADMIN' } });
  console.log(`Admin: created ${email}.`);
}

try {
  const match = await ensureDemoMatch();
  console.log(`Match: "${match.id}" ready (status ${match.status}, lastSeq ${match.lastSeq}).`);
  await seedAdmin();
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
