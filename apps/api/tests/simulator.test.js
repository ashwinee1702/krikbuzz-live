import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runRate } from '@krikbuzz/shared';
import { applyOutcome, createInitialState } from '../src/engine/index.js';

const fresh = () => createInitialState({ round: 1, seed: 1, oversPerInnings: 1 });
const dot = { kind: 'legal', runsOffBat: 0 };

describe('scoring rules', () => {
  it.each([0, 1, 2, 3, 4, 6])('scores %i off the bat and rotates only on odd runs', (n) => {
    const { next } = applyOutcome(fresh(), { kind: 'legal', runsOffBat: n });
    expect([next.runs, next.legalBalls, next.striker]).toEqual([n, 1, n % 2]);
  });
  it('counts leg byes as extras on a legal ball', () => {
    const { draft } = applyOutcome(fresh(), { kind: 'legal_extra', extraType: 'leg_bye', runs: 1 });
    expect([draft.runsOffBat, draft.extraRuns, draft.isLegal]).toEqual([0, 1, true]);
  });
  it('rejects impossible states', () => {
    expect(() => applyOutcome(fresh(), { kind: 'legal', runsOffBat: 5 })).toThrow();
    expect(() => applyOutcome(fresh(), { ...dot, wicket: { kind: 'bowled', out: 'nonStriker' } })).toThrow();
    expect(() => applyOutcome({ ...fresh(), wickets: 10 }, dot)).toThrow('ended');
    expect(() => applyOutcome({ ...fresh(), legalBalls: 6 }, dot)).toThrow('ended');
  });
  it('calculates run rate with partial overs', () => {
    expect([runRate(14, 14), runRate(9, 6), runRate(0, 0)]).toEqual([6, 9, 0]);
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)('simulator (real PostgreSQL)', () => {
  const ids = [];
  let prisma, append, start, onBall;
  const newMatch = async () => {
    const id = `sim-${randomBytes(4).toString('hex')}`;
    ids.push(id);
    await prisma.match.create({ data: { id, name: id, status: 'LIVE', oversPerInnings: 1 } });
    return id;
  };
  const balls = (matchId) => prisma.ball.findMany({ where: { matchId }, orderBy: { seq: 'asc' } });
  const gapless = (rows) => expect(rows.map((b) => b.seq)).toEqual(rows.map((_, i) => i + 1));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn) => {
    for (let i = 0; i < 100 && !(await fn()); i++) await wait(50);
    expect(await fn()).toBeTruthy();
  };

  beforeAll(async () => {
    ({ prisma } = await import('../src/lib/prisma.js'));
    ({ appendNextDelivery: append } = await import('../src/services/ball.service.js'));
    ({ startDemoRunner: start } = await import('../src/demoRunner.js'));
    ({ onBall } = await import('../src/lib/events.js'));
  });
  afterAll(async () => {
    await prisma.match.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it('moves through innings and rounds with matching scoreboard totals', async () => {
    const id = await newMatch();
    for (let i = 0; i < 6; i++) await append(id, { outcome: dot });
    for (let i = 0; i < 2; i++) await append(id, { outcome: { kind: 'legal', runsOffBat: 1 } });
    await append(id, { outcome: dot }); // chase of 1 was won on ball 7, so this starts round 2
    const rows = await balls(id);
    gapless(rows);
    expect(rows.map((b) => b.inningsNumber)).toEqual([1, 1, 1, 1, 1, 1, 2, 3, 3]);
    for (const inn of await prisma.innings.findMany({ where: { matchId: id } })) {
      const own = rows.filter((b) => b.inningsId === inn.id);
      expect(inn.totalRuns).toBe(own.reduce((n, b) => n + b.totalRuns, 0));
      expect(inn.legalBalls).toBe(own.filter((b) => b.isLegal).length);
    }
  });

  it('persists byes off a no-ball and carries the free hit through the database', async () => {
    const id = await newMatch();
    await append(id, { outcome: { kind: 'no_ball', runsOffBat: 0, extraType: 'leg_bye', runs: 2 } });
    await append(id, { outcome: { kind: 'legal', runsOffBat: 0, wicket: { kind: 'bowled', out: 'striker' } } });
    const [a, b] = await balls(id);
    expect([a.extraRuns, a.legByeRuns, a.freeHit, b.freeHit, b.wicket]).toEqual([3, 2, false, true, false]);
  });

  it('keeps seq unique under concurrent writers', async () => {
    const id = await newMatch();
    await Promise.all(Array.from({ length: 10 }, () => append(id, { outcome: dot })));
    const rows = await balls(id);
    expect(rows).toHaveLength(10);
    gapless(rows);
  });

  it('rolls back everything and publishes nothing when a write fails', async () => {
    const id = await newMatch();
    await append(id, { outcome: dot });
    const snapshot = () => Promise.all([prisma.match.findUnique({ where: { id } }), prisma.innings.findMany({ where: { matchId: id } }), balls(id)]);
    const before = await snapshot();
    const published = [];
    const off = onBall((b) => published.push(b));
    // Fail on the match update, after the innings and ball writes.
    await prisma.$executeRawUnsafe(`CREATE FUNCTION sim_fail() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER sim_fail BEFORE UPDATE ON matches FOR EACH ROW WHEN (NEW.id = '${id}') EXECUTE FUNCTION sim_fail()`);
    try {
      await expect(append(id, { outcome: { kind: 'legal', runsOffBat: 4 } })).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER sim_fail ON matches');
      await prisma.$executeRawUnsafe('DROP FUNCTION sim_fail()');
      off();
    }
    expect(await snapshot()).toEqual(before);
    expect(published).toEqual([]);
  });

  it('runs one of two simulators, and the standby takes over', async () => {
    const id = await newMatch();
    const runners = [0, 1].map(() => start({ matchId: id, tickMs: 200, retryMs: 50 }));
    try {
      await wait(1000);
      expect(runners.filter((r) => r.isLeader())).toHaveLength(1);
      const count = (await balls(id)).length;
      expect(count).toBeGreaterThanOrEqual(3);
      expect(count).toBeLessThanOrEqual(7); // two producers would make about 10
      const [leader, standby] = runners[0].isLeader() ? runners : [runners[1], runners[0]];
      await leader.stop();
      const at = (await balls(id)).length;
      await until(async () => standby.isLeader() && (await balls(id)).length >= at + 3);
      gapless(await balls(id));
    } finally {
      await Promise.all(runners.map((r) => r.stop()));
    }
  });
});
