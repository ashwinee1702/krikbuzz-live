// Stand-ins replace PostgreSQL, Prisma, Redis and JWT: these check application logic only.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { Prisma } from '@prisma/client';
import { chatDecision } from '../../src/ai/features.js';
import { budgeted } from '../../src/lib/budgeted.js';
import { createBudget } from '../../src/lib/localBudget.js';
import { createSharedStore } from '../../src/lib/redisLayer.js';
import { scorePrediction } from '../../../../packages/shared/src/types.js';

const match = { status: 'LIVE', currentInnings: 1, oversPerInnings: 20 };
const made = new Set();
const revoked = new Set();
let started = false;
globalThis.fakePrisma = {
  $transaction: (fn) => fn({
    $queryRaw: async () => [match],
    ball: { findFirst: async () => (started ? { id: 1 } : null) },
    prediction: { create: async ({ data }) => { // models the unique index
      const key = `${data.userId}:${data.over}`;
      if (made.has(key)) throw new Prisma.PrismaClientKnownRequestError('P2002');
      made.add(key);
      return data;
    } },
  }),
  user: { findUnique: async () => null },
  revokedToken: {
    findUnique: async ({ where }) => (revoked.has(where.jti) ? where : null),
    createMany: async ({ data }) => data.forEach((d) => revoked.add(d.jti)),
    deleteMany: async () => {},
  },
};
const { requireAuth, setRevocationCheck } = await import('../../src/middleware/auth.js');
const { createPrediction } = await import('../../src/services/prediction.service.js');
const { isTokenRevoked, revokeToken } = await import('../../src/services/session.service.js');
const pick = { innings: 1, over: 0, bucket: '0-5' };

test('five concurrent submissions store one prediction', async () => {
  const all = await Promise.allSettled(Array.from({ length: 5 }, () => createPrediction('u', 'm', pick)));
  assert.equal(all.filter((r) => r.status === 'fulfilled').length, 1);
  assert.ok(all.filter((r) => r.status === 'rejected').every((r) => r.reason.code === 'ALREADY_PREDICTED'));
});
test('started over, wrong innings, out of range and finished match are refused', async () => {
  const code = (input) => createPrediction('v', 'm', input).then(() => 'ok', (e) => e.code);
  assert.equal(await code({ ...pick, innings: 2 }), 'INNINGS_NOT_CURRENT');
  assert.equal(await code({ ...pick, over: 20 }), 'OVER_OUT_OF_RANGE');
  started = true;
  assert.equal(await code(pick), 'OVER_ALREADY_STARTED');
  match.status = 'COMPLETED';
  assert.equal(await code(pick), 'MATCH_NOT_LIVE');
});
test('scoring: exact 10, adjacent 3, far 0', () => {
  assert.deepEqual(['0-5', '6-10', '11+'].map((b) => scorePrediction('0-5', b)), [10, 3, 0]);
});
test('a logged-out token is refused, others work, lookup failure rejects', async () => {
  setRevocationCheck(isTokenRevoked);
  const call = (t) => new Promise((done) => requireAuth({ headers: { authorization: `Bearer ${t}` } }, {}, (e) => done(e ? e.code ?? 'error' : 'ok')));
  await revokeToken('a');
  await revokeToken('a');
  assert.deepEqual([await call('a'), await call('b')], ['TOKEN_REVOKED', 'ok']);
  setRevocationCheck(async () => { throw new Error('db down'); });
  assert.equal(await call('b'), 'error');
  assert.ok(readFileSync(new URL('../../src/app.js', import.meta.url), 'utf8').includes('setRevocationCheck(isTokenRevoked)'));
});
test('failed-login count is shared across instances and successes are returned', async () => {
  const counts = new Map();
  const redis = {
    hit: async (k) => (counts.set(k, (counts.get(k) ?? 0) + 1), { count: counts.get(k), ttl: 1000 }),
    undo: async (k) => counts.set(k, counts.get(k) - 1),
  };
  const [a, b] = [createSharedStore(redis, 'login'), createSharedStore(redis, 'login')];
  await a.increment('ip');
  assert.equal((await b.increment('ip')).totalHits, 2);
  await b.decrement('ip');
  assert.equal((await a.increment('ip')).totalHits, 2);
});
test('an exhausted budget does not affect another, and moderation fails closed', async () => {
  const ai = { generate: async () => '{"allowed":true}' };
  const spent = budgeted(ai, createBudget(0));
  assert.equal((await chatDecision('that umpire decision', spent)).status, 503);
  assert.equal((await chatDecision('that umpire decision', budgeted(ai, createBudget(1)))).status, 201);
});
test('migration names have unique timestamps and the new table has SQL', () => {
  const dir = new URL('../../prisma/migrations/', import.meta.url);
  const names = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  assert.equal(new Set(names.map((n) => n.split('_')[0])).size, names.length);
  const sql = names.map((n) => readFileSync(new URL(`${n}/migration.sql`, dir), 'utf8')).join('');
  assert.ok(sql.includes('CREATE TABLE "revoked_tokens"'));
});
test('images run unprivileged with health checks', () => {
  for (const app of ['api', 'web']) {
    const file = readFileSync(new URL(`../../../${app}/Dockerfile`, import.meta.url), 'utf8');
    assert.match(file, /^USER node$/m);
    assert.match(file, /^HEALTHCHECK /m);
  }
});
