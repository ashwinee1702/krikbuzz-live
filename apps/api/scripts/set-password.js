// Operator password recovery:  npm run user:password -- someone@example.com
// The password is prompted for (or piped on stdin), never taken from the command line.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { newPasswordSchema } from '@krikbuzz/shared';
import { prisma } from '../src/lib/prisma.js';
import { setPassword } from '../src/services/password.service.js';

const email = process.argv[2];

function ask(question) {
  let muted = false;
  const output = new Writable({ write(chunk, _e, done) { if (!muted) process.stdout.write(chunk); done(); } });
  const rl = createInterface({ input: process.stdin, output, terminal: Boolean(process.stdin.isTTY) });
  return new Promise((resolve) => {
    let answered = false;
    rl.question(question, (answer) => { answered = true; rl.close(); process.stdout.write('\n'); resolve(answer); });
    rl.on('close', () => { if (!answered) resolve(''); });
    muted = true; // the prompt is already written; hide what is typed
  });
}

try {
  if (!email) throw new Error('Usage: npm run user:password -- <email>');
  const parsed = newPasswordSchema.safeParse(await ask('New password (8+ characters): '));
  if (!parsed.success) throw new Error(parsed.error.issues[0].message);
  await setPassword(email, parsed.data);
  console.log('Password set. All existing sessions for this account are signed out.');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
