// Integration tests against a REAL PostgreSQL database. Skipped unless TEST_DATABASE_URL is set
// (and different from DATABASE_URL). Apply migrations first: npm run test:db:migrate -w @krikbuzz/api
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bucketForRuns, PREDICTION_BUCKETS, scorePrediction } from '@krikbuzz/shared';
import { JWT_ISSUER } from '../src/lib/jwt.js';
import { startServer } from './helpers/server.js';

const hasDb = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!hasDb)('API integration (real PostgreSQL)', () => {
  const runId = randomBytes(4).toString('hex');
  const matchId = `test-${runId}`;
  const fan = { email: `fan-${runId}@example.com`, password: 'correct horse battery', name: 'Test Fan' };
  const admin = { email: `admin-${runId}@example.com`, password: 'admin password 12345', name: 'Test Admin' };
  const SEEDED_BALLS = 8;

  let srv, prisma, appendNextDelivery, fanToken, adminToken;

  beforeAll(async () => {
    ({ prisma } = await import('../src/lib/prisma.js'));
    ({ appendNextDelivery } = await import('../src/services/ball.service.js'));
    const bcrypt = (await import('bcryptjs')).default;
    srv = await startServer();

    await prisma.match.create({ data: { id: matchId, name: 'Integration Match', status: 'LIVE', oversPerInnings: 20 } });
    // Real deliveries from the real engine, persisted through the real pipeline.
    for (let i = 0; i < SEEDED_BALLS; i++) await appendNextDelivery(matchId);

    // Admins cannot be created through the API; create one directly, as the seed script does.
    await prisma.user.create({
      data: { email: admin.email, name: admin.name, passwordHash: await bcrypt.hash(admin.password, 4), role: 'ADMIN' },
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: [fan.email, admin.email] } } });
    await prisma.match.deleteMany({ where: { id: matchId } }); // cascades to innings, balls, predictions, chat
    await prisma.$disconnect();
    await srv.close();
  });

  describe('signup', () => {
    it('creates a FAN, returns a token and user, never the password hash', async () => {
      const r = await srv.request('POST', '/api/auth/signup', { body: fan });
      expect(r.status).toBe(201);
      expect(r.json.user).toMatchObject({ email: fan.email, name: fan.name, role: 'FAN' });
      expect(typeof r.json.token).toBe('string');
      expect(r.text).not.toContain('passwordHash');
      expect(r.text).not.toContain(fan.password);
      fanToken = r.json.token;

      const row = await prisma.user.findUnique({ where: { email: fan.email } });
      expect(row.role).toBe('FAN');
      expect(row.passwordHash).not.toBe(fan.password);
      expect(row.passwordHash.startsWith('$2')).toBe(true); // bcrypt
    });

    it('rejects a duplicate email (case-insensitively) with 409', async () => {
      const r = await srv.request('POST', '/api/auth/signup', { body: { ...fan, email: fan.email.toUpperCase() } });
      expect(r.status).toBe(409);
      expect(r.json.error.code).toBe('ACCOUNT_EXISTS');
    });

    it('does not let a client choose ADMIN', async () => {
      const email = `evil-${runId}@example.com`;
      const r = await srv.request('POST', '/api/auth/signup', { body: { ...fan, email, role: 'ADMIN' } });
      expect(r.status).toBe(400);
      expect(await prisma.user.findUnique({ where: { email } })).toBe(null);
    });
  });

  describe('login', () => {
    it('returns a verifiable JWT for correct credentials', async () => {
      const r = await srv.request('POST', '/api/auth/login', { body: { email: fan.email, password: fan.password } });
      expect(r.status).toBe(200);
      expect(r.json.user.email).toBe(fan.email);
      expect(r.text).not.toContain('passwordHash');
      const claims = jwt.verify(r.json.token, process.env.JWT_SECRET, { algorithms: ['HS256'], issuer: JWT_ISSUER });
      expect(claims.sub).toBe(r.json.user.id);
      expect(claims.role).toBe('FAN');
      expect(claims.exp).toBeGreaterThan(claims.iat);
    });

    it('rejects a wrong password and an unknown email with the same 401 message', async () => {
      const wrong = await srv.request('POST', '/api/auth/login', { body: { email: fan.email, password: 'not the password' } });
      const unknown = await srv.request('POST', '/api/auth/login', { body: { email: `nobody-${runId}@example.com`, password: 'whatever123' } });
      expect(wrong.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(wrong.json.error.code).toBe('INVALID_CREDENTIALS');
      expect(wrong.json.error.message).toBe(unknown.json.error.message);
    });

    it('logs the admin in and issues an ADMIN token', async () => {
      const r = await srv.request('POST', '/api/auth/login', { body: { email: admin.email, password: admin.password } });
      expect(r.status).toBe(200);
      expect(r.json.user.role).toBe('ADMIN');
      adminToken = r.json.token;
    });
  });

  describe('tokens and roles on real routes', () => {
    it('rejects an expired token with 401 TOKEN_EXPIRED', async () => {
      const now = Math.floor(Date.now() / 1000);
      const expired = jwt.sign({ role: 'FAN', iat: now - 7200 }, process.env.JWT_SECRET, {
        algorithm: 'HS256', subject: 'whoever', issuer: JWT_ISSUER, expiresIn: 60,
      });
      const r = await srv.request('POST', `/api/matches/${matchId}/chat`, { token: expired, body: { text: 'hello' } });
      expect(r.status).toBe(401);
      expect(r.json.error.code).toBe('TOKEN_EXPIRED');
    });

    it('forbids a FAN from the admin-only simulate endpoint (403)', async () => {
      const before = await prisma.match.findUnique({ where: { id: matchId } });
      const r = await srv.request('POST', `/api/matches/${matchId}/simulate`, { token: fanToken, body: { count: 1 } });
      expect(r.status).toBe(403);
      const after = await prisma.match.findUnique({ where: { id: matchId } });
      expect(after.lastSeq).toBe(before.lastSeq); // nothing was generated
    });

    it('forbids a forged ADMIN claim when the database says FAN', async () => {
      const fanRow = await prisma.user.findUnique({ where: { email: fan.email } });
      const forged = jwt.sign({ role: 'ADMIN' }, process.env.JWT_SECRET, {
        algorithm: 'HS256', subject: fanRow.id, issuer: JWT_ISSUER, expiresIn: 60,
      });
      const r = await srv.request('POST', `/api/matches/${matchId}/simulate`, { token: forged, body: { count: 1 } });
      expect(r.status).toBe(403);
    });

    it('lets an ADMIN simulate and appends consecutive sequence numbers', async () => {
      const before = await prisma.match.findUnique({ where: { id: matchId } });
      const r = await srv.request('POST', `/api/matches/${matchId}/simulate`, { token: adminToken, body: { count: 2 } });
      expect(r.status).toBe(201);
      expect(r.json.balls.map((b) => b.seq)).toEqual([before.lastSeq + 1, before.lastSeq + 2]);
      expect(r.json.lastSeq).toBe(before.lastSeq + 2);
    });
  });

  describe('matches', () => {
    it('GET /api/health still answers ok', async () => {
      expect((await srv.request('GET', '/api/health')).json).toEqual({ status: 'ok' });
      expect((await srv.request('GET', '/api/health/ready')).json).toMatchObject({ status: 'ok', db: 'up', simulator: 'disabled' });
    });

    it('GET /api/matches lists matches stored in PostgreSQL', async () => {
      const r = await srv.request('GET', '/api/matches');
      expect(r.status).toBe(200);
      const m = r.json.matches.find((x) => x.id === matchId);
      expect(m).toMatchObject({ id: matchId, name: 'Integration Match', status: 'LIVE' });
      expect(m.lastSeq).toBeGreaterThanOrEqual(SEEDED_BALLS);
      expect(typeof m.runs).toBe('number');
    });

    it('returns 404 for an unknown match id', async () => {
      const r = await srv.request('GET', `/api/matches/does-not-exist-${runId}/balls?since=0`);
      expect(r.status).toBe(404);
      expect(r.json.error.code).toBe('NOT_FOUND');
    });
  });

  describe('GET /api/matches/:id/balls?since=<seq>', () => {
    it('returns every delivery in ascending seq order from since=0', async () => {
      const r = await srv.request('GET', `/api/matches/${matchId}/balls?since=0`);
      expect(r.status).toBe(200);
      const seqs = r.json.balls.map((b) => b.seq);
      expect(seqs.length).toBeGreaterThanOrEqual(SEEDED_BALLS);
      expect(seqs).toEqual(seqs.map((_, i) => i + 1)); // 1..N, gapless and sorted
      expect(r.json.hasMore).toBe(false);
    });

    it('returns only deliveries with seq greater than since', async () => {
      const r = await srv.request('GET', `/api/matches/${matchId}/balls?since=3`);
      expect(r.json.balls[0].seq).toBe(4);
      expect(r.json.balls.every((b) => b.seq > 3)).toBe(true);
    });

    it('returns an empty list when since is at or beyond the latest seq', async () => {
      const m = await prisma.match.findUnique({ where: { id: matchId } });
      const r = await srv.request('GET', `/api/matches/${matchId}/balls?since=${m.lastSeq}`);
      expect(r.json.balls).toEqual([]);
      expect(r.json.hasMore).toBe(false);
      expect(r.json.nextSince).toBe(m.lastSeq);
    });

    it('paginates with limit without skipping or repeating a delivery', async () => {
      const all = (await srv.request('GET', `/api/matches/${matchId}/balls?since=0`)).json.balls.map((b) => b.seq);
      const collected = [];
      let since = 0;
      for (let guard = 0; guard < 50; guard++) {
        const page = (await srv.request('GET', `/api/matches/${matchId}/balls?since=${since}&limit=3`)).json;
        expect(page.balls.length).toBeLessThanOrEqual(3);
        collected.push(...page.balls.map((b) => b.seq));
        since = page.nextSince;
        if (!page.hasMore) break;
      }
      expect(collected).toEqual(all);
    });

    it('returns well-formed deliveries', async () => {
      const [b] = (await srv.request('GET', `/api/matches/${matchId}/balls?since=0&limit=1`)).json.balls;
      expect(b).toMatchObject({ matchId, seq: 1, over: 0, round: 1, innings: 1 });
      expect(b.totalRuns).toBe(b.runsOffBat + b.extraRuns);
      expect(typeof b.commentary).toBe('string');
    });
  });

  describe('predictions (over-runs buckets)', () => {
    it('requires auth, accepts a future over once, and rejects duplicates and started overs', async () => {
      const path = `/api/matches/${matchId}/predictions`;
      const body = { innings: 1, over: 12, bucket: '6-10' };
      expect((await srv.request('POST', path, { body })).status).toBe(401);

      const ok = await srv.request('POST', path, { token: fanToken, body });
      expect(ok.status).toBe(201);
      expect(ok.json.prediction).toMatchObject({ innings: 1, over: 12, bucket: '6-10', status: 'PENDING', points: 0 });

      const dup = await srv.request('POST', path, { token: fanToken, body: { ...body, bucket: '11+' } });
      expect(dup.status).toBe(409);
      expect(dup.json.error.code).toBe('ALREADY_PREDICTED');

      const started = await srv.request('POST', path, { token: fanToken, body: { innings: 1, over: 0, bucket: '0-5' } });
      expect(started.status).toBe(409);
      expect(started.json.error.code).toBe('OVER_ALREADY_STARTED');
    });

    it('accepts each exact bucket string and rejects the old names', async () => {
      const path = `/api/matches/${matchId}/predictions`;
      for (const [n, bucket] of PREDICTION_BUCKETS.entries()) {
        const r = await srv.request('POST', path, { token: fanToken, body: { innings: 1, over: 13 + n, bucket } });
        expect(r.status).toBe(201);
        expect(r.json.prediction.bucket).toBe(bucket);
      }
      const old = await srv.request('POST', path, { token: fanToken, body: { innings: 1, over: 17, bucket: 'LOW' } });
      expect(old.status).toBe(400);
    });

    it('stores only one of several simultaneous predictions for the same over', async () => {
      const path = `/api/matches/${matchId}/predictions`;
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, n) =>
          srv.request('POST', path, { token: fanToken, body: { innings: 1, over: 18, bucket: PREDICTION_BUCKETS[n % 3] } }),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
      expect(await prisma.prediction.count({ where: { matchId, over: 18 } })).toBe(1);
    });

    it('the database itself refuses any other bucket value', async () => {
      const user = await prisma.user.findUnique({ where: { email: fan.email } });
      await expect(
        prisma.prediction.create({ data: { userId: user.id, matchId, innings: 1, over: 19, bucket: 'LOW' } }),
      ).rejects.toThrow();
    });

    it('settles all three buckets from the real runs of the finished over (10 / 3 / 0)', async () => {
      const over = 2;
      const users = [];
      for (const [n, bucket] of PREDICTION_BUCKETS.entries()) {
        const email = `scorer${n}-${runId}@example.com`;
        const user = await prisma.user.create({ data: { email, name: `Scorer ${n}`, passwordHash: 'unused' } });
        await prisma.prediction.create({ data: { userId: user.id, matchId, innings: 1, over, bucket } });
        users.push(user);
      }
      const where = { matchId, innings: 1, over };
      for (let k = 0; k < 400; k++) {
        if ((await prisma.prediction.count({ where: { ...where, status: 'PENDING' } })) === 0) break;
        await appendNextDelivery(matchId);
      }
      const agg = await prisma.ball.aggregate({ where: { matchId, inningsNumber: 1, overNumber: over }, _sum: { totalRuns: true } });
      const actual = bucketForRuns(agg._sum.totalRuns);
      const lb = (await srv.request('GET', `/api/matches/${matchId}/leaderboard`)).json.leaderboard;

      for (const [n, bucket] of PREDICTION_BUCKETS.entries()) {
        const p = await prisma.prediction.findFirst({ where: { ...where, userId: users[n].id } });
        expect(p.points).toBe(scorePrediction(bucket, actual));
        expect(p.status).toBe(bucket === actual ? 'WON' : 'LOST');
        expect(lb.find((e) => e.userId === users[n].id)).toMatchObject({ points: p.points, total: 1 });
      }
      await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    });
  });

  describe('leaderboard ranking', () => {
    it('sums points, shares ranks on ties, skips the next rank and ignores pending', async () => {
      const id = `lb-${runId}`;
      await prisma.match.create({ data: { id, name: 'Ranking' } });
      const users = [];
      try {
        for (const [n, points] of [[10, 3], [10, 3], [3, 0]].entries()) {
          const u = await prisma.user.create({ data: { email: `lb${n}-${runId}@example.com`, name: `Rank ${n}`, passwordHash: 'unused' } });
          users.push(u.id);
          await prisma.prediction.createMany({ data: [
            ...points.map((p, over) => ({ userId: u.id, matchId: id, innings: 1, over, bucket: '0-5', points: p, status: p === 10 ? 'WON' : 'LOST' })),
            { userId: u.id, matchId: id, innings: 1, over: 9, bucket: '0-5' },
          ] });
        }
        const lb = (await srv.request('GET', `/api/matches/${id}/leaderboard`)).json.leaderboard;
        expect(lb.map((e) => [e.rank, e.points, e.correct, e.total])).toEqual([[1, 13, 1, 2], [1, 13, 1, 2], [3, 3, 0, 2]]);
      } finally {
        await prisma.match.delete({ where: { id } });
        await prisma.user.deleteMany({ where: { id: { in: users } } });
      }
    });
  });

  describe('innings end and constraints', () => {
    it('voids unbowled overs and rolls back an inconsistent ball', async () => {
      const id = `void-${runId}`;
      await prisma.match.create({ data: { id, name: 'Void', status: 'LIVE', oversPerInnings: 20 } });
      const user = await prisma.user.create({ data: { email: `void-${runId}@example.com`, name: 'Void Fan', passwordHash: 'unused' } });
      try {
        await prisma.prediction.create({ data: { userId: user.id, matchId: id, innings: 1, over: 5, bucket: '0-5' } });
        // ten run outs end the innings in over index 1, so over index 5 is never bowled
        for (let i = 0; i < 10; i++) await appendNextDelivery(id, { outcome: { kind: 'legal', runsOffBat: 0, wicket: { kind: 'run_out', out: 'striker' } } });
        expect((await prisma.prediction.findFirst({ where: { matchId: id } })).status).toBe('VOID');
        const ball = await prisma.ball.findFirst({ where: { matchId: id } });
        await expect(prisma.$transaction(async (tx) => {
          await tx.match.update({ where: { id }, data: { lastSeq: 999 } });
          await tx.ball.create({ data: { ...ball, id: undefined, seq: 999, totalRuns: 50 } });
        })).rejects.toThrow();
        expect((await prisma.match.findUnique({ where: { id } })).lastSeq).toBe(10);
      } finally {
        await prisma.match.delete({ where: { id } });
        await prisma.user.delete({ where: { id: user.id } });
      }
    });
  });

  describe('profile and global rankings', () => {
    it('protects /me, paginates, and agrees with stored predictions', async () => {
      expect((await srv.request('GET', '/api/me/stats')).status).toBe(401);
      const me = (await srv.request('GET', '/api/me/stats', { token: fanToken })).json;
      const mine = (await srv.request('GET', '/api/me/predictions?page=1', { token: fanToken })).json;
      expect(me.user.email).toBe(fan.email);
      expect(mine.total).toBe(await prisma.prediction.count({ where: { user: { email: fan.email } } }));
      expect((await srv.request('GET', '/api/leaderboard?page=0')).status).toBe(400);
      expect((await srv.request('GET', '/api/leaderboard')).status).toBe(200);
      expect((await srv.request('GET', `/api/matches/${matchId}/innings/1`)).json.balls.length > 0).toBe(true);
    });
  });

  describe('display names', () => {
    it('rejects an abusive name with 422 and creates no account', async () => {
      const email = `rude-${runId}@example.com`;
      const r = await srv.request('POST', '/api/auth/signup', { body: { email, password: 'long enough pw', name: 'kill yourself' } });
      expect(r.status).toBe(422);
      expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
    });
  });

  describe('chat', () => {
    it('stores a message for the authenticated user (identity from the token, not the body)', async () => {
      const r = await srv.request('POST', `/api/matches/${matchId}/chat`, { token: fanToken, body: { text: ' great over! ' } });
      expect(r.status).toBe(201);
      expect(r.json.message).toMatchObject({ text: 'great over!', name: fan.name, matchId });
      const spoof = await srv.request('POST', `/api/matches/${matchId}/chat`, {
        token: fanToken, body: { text: 'hi', userId: 'someone-else' },
      });
      expect(spoof.status).toBe(400); // unknown field rejected
    });
  });
});
