import { publicName } from '../ai/features.js';
import { prisma } from '../lib/prisma.js';
import { toBallEvent } from './mappers.js';
import { rankingRow } from './rankingRow.js';
import { notFound } from '../lib/errors.js';

export const PAGE_SIZE = 20;
const row = (r) => rankingRow(r, publicName(r.name));

/** Ranks every user with a settled prediction. userId set: only that user's row. */
const ranked = (limit, offset, userId = null) => prisma.$queryRaw`
  WITH t AS (SELECT "userId", SUM(points)::int AS points, (COUNT(*) FILTER (WHERE status = 'WON'))::int AS exact,
      (COUNT(*) FILTER (WHERE status = 'LOST' AND points > 0))::int AS adjacent, COUNT(*)::int AS settled
    FROM predictions WHERE status IN ('WON', 'LOST') GROUP BY "userId"),
  r AS (SELECT t.*, (RANK() OVER (ORDER BY points DESC))::int AS rank, (COUNT(*) OVER ())::int AS players FROM t)
  SELECT r.*, u.name FROM r JOIN users u ON u.id = r."userId"
  WHERE ${userId}::text IS NULL OR r."userId" = ${userId}
  ORDER BY r.rank, r."userId" LIMIT ${limit} OFFSET ${offset}`;

export async function globalLeaderboard(page) {
  const rows = await ranked(PAGE_SIZE, (page - 1) * PAGE_SIZE);
  // Past the last page there is no row to carry the total, so read it from the first one.
  const players = rows[0]?.players ?? (page > 1 ? (await ranked(1, 0))[0]?.players : 0) ?? 0;
  return { page, pageSize: PAGE_SIZE, players, leaderboard: rows.map(row) };
}
export async function myStats(userId) {
  const [mine, user, matches] = await Promise.all([
    ranked(1, 0, userId),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true, createdAt: true } }),
    prisma.prediction.groupBy({ by: ['matchId'], where: { userId }, orderBy: { matchId: 'asc' }, _count: { _all: true }, _sum: { points: true } }),
  ]);
  const found = await prisma.match.findMany({ where: { id: { in: matches.map((m) => m.matchId) } }, select: { id: true, name: true } });
  const names = new Map(found.map((m) => [m.id, m.name]));
  return { user, stats: mine[0] ? row(mine[0]) : null, matches: matches.map((m) => ({ matchId: m.matchId, matchName: names.get(m.matchId) ?? m.matchId, predictions: m._count._all, points: m._sum.points ?? 0 })) };
}
export async function myPredictions(userId, page) {
  const [total, predictions] = await Promise.all([
    prisma.prediction.count({ where: { userId } }),
    prisma.prediction.findMany({ where: { userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
      select: { id: true, matchId: true, innings: true, over: true, bucket: true, status: true, points: true, match: { select: { name: true } } } }),
  ]);
  return { page, pageSize: PAGE_SIZE, total, predictions: predictions.map(({ match, ...p }) => ({ ...p, matchName: match.name })) };
}
export async function listInnings(matchId) {
  if (!(await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } }))) throw notFound('Match');
  const rows = await prisma.innings.findMany({ where: { matchId }, orderBy: { inningsNumber: 'desc' }, take: 40,
    include: { balls: { orderBy: { seq: 'desc' }, take: 1, select: { result: true } } } });
  return rows.map((i) => ({ inningsNumber: i.inningsNumber, battingTeam: i.battingTeam, runs: i.totalRuns, wickets: i.wickets,
    legalBalls: i.legalBalls, status: i.status, result: i.balls[0]?.result ?? null }));
}
export async function inningsBalls(matchId, inningsNumber) {
  const rows = await prisma.ball.findMany({ where: { matchId, inningsNumber }, orderBy: { seq: 'asc' } });
  if (!rows.length) throw notFound('Innings');
  return rows.map(toBallEvent);
}
