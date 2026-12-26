// REAL PostgreSQL only. Skipped unless TEST_DATABASE_URL is set; apply migrations first.
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe.skipIf(!process.env.TEST_DATABASE_URL)('prediction integrity and revocation (real PostgreSQL)', () => {
  const id = `pred-${randomBytes(4).toString('hex')}`;
  let prisma, predict, deliver, sessions, sign;
  const users = [];
  const pick = (bucket) => ({ innings: 1, over: 0, bucket });

  beforeAll(async () => {
    ({ prisma } = await import('../src/lib/prisma.js'));
    ({ createPrediction: predict } = await import('../src/services/prediction.service.js'));
    ({ appendNextDelivery: deliver } = await import('../src/services/ball.service.js'));
    sessions = await import('../src/services/session.service.js');
    ({ signAccessToken: sign } = await import('../src/lib/jwt.js'));
    await prisma.match.create({ data: { id, name: id, status: 'LIVE', oversPerInnings: 2 } });
    for (const n of [0, 1, 2]) users.push(await prisma.user.create({ data: { name: 'P', email: `${id}-${n}@example.com`, passwordHash: 'x' } }));
  });
  afterAll(async () => {
    await prisma.match.deleteMany({ where: { id } });
    await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    await prisma.$disconnect();
  });

  it('stores one row for ten simultaneous submissions', async () => {
    const all = await Promise.allSettled(Array.from({ length: 10 }, () => predict(users[0].id, id, pick('6-10'))));
    expect(all.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(all.filter((r) => r.status === 'rejected').map((r) => r.reason.code)).toEqual(Array(9).fill('ALREADY_PREDICTED'));
    expect(await prisma.prediction.count({ where: { userId: users[0].id, matchId: id } })).toBe(1);
  });
  it('locks the started over and scores exact, adjacent and far', async () => {
    await predict(users[1].id, id, pick('0-5'));
    await deliver(id, { outcome: { kind: 'legal', runsOffBat: 1 } });
    await expect(predict(users[2].id, id, pick('11+'))).rejects.toMatchObject({ code: 'OVER_ALREADY_STARTED' });
    for (let i = 0; i < 5; i++) await deliver(id, { outcome: { kind: 'legal', runsOffBat: 1 } });
    const rows = await prisma.prediction.findMany({ where: { matchId: id }, orderBy: { points: 'desc' } });
    expect(rows.map((r) => [r.status, r.points])).toEqual([['WON', 10], ['LOST', 3]]);
  });
  it('revokes one token and not another', async () => {
    const [a, b] = [sign(users[0]), sign(users[0])];
    await Promise.all([sessions.revokeToken(a), sessions.revokeToken(a)]);
    expect([await sessions.isTokenRevoked(a), await sessions.isTokenRevoked(b)]).toEqual([true, false]);
  });
});
