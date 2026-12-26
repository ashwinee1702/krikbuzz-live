import { Prisma } from '@prisma/client';
import { publicName } from '../ai/features.js';
import { AppError, conflict, notFound } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';

/**
 * Predict how many runs a not-yet-started over will produce (bucketed).
 * The match row is share-locked while checking, which blocks the ball writer's FOR UPDATE, so
 * a prediction can never be recorded for an over that is starting concurrently.
 * @unique(userId, matchId, innings, over) enforces one prediction per over.
 */
export async function createPrediction(userId, matchId, { innings, over, bucket }) {
  try {
    return await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT "status", "currentInnings", "oversPerInnings" FROM matches WHERE id = ${matchId} FOR SHARE`;
      if (rows.length === 0) throw notFound('Match');
      const m = rows[0];

      // The demo loops: between rounds, only the first over of the next round is open.
      const nextRound = m.status === 'COMPLETED' && matchId === 'demo' && innings === m.currentInnings + 1 && over === 0;
      if (m.status === 'COMPLETED' && !nextRound) throw conflict('MATCH_NOT_LIVE', 'This match is not accepting predictions');
      const current = nextRound ? innings : Math.max(1, m.currentInnings);
      if (innings !== current) throw conflict('INNINGS_NOT_CURRENT', `Predictions are open for innings ${current}`);
      if (over >= m.oversPerInnings) {
        throw new AppError(400, 'OVER_OUT_OF_RANGE', `Over must be between 0 and ${m.oversPerInnings - 1}`);
      }
      const started = await tx.ball.findFirst({
        where: { matchId, inningsNumber: innings, overNumber: over },
        select: { id: true },
      });
      if (started) throw conflict('OVER_ALREADY_STARTED', 'That over has already started');

      const p = await tx.prediction.create({ data: { userId, matchId, innings, over, bucket } });
      return { id: p.id, matchId, innings: p.innings, over: p.over, bucket: p.bucket, status: p.status, points: p.points };
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('ALREADY_PREDICTED', 'You already predicted this over');
    }
    throw err;
  }
}

export async function getLeaderboard(matchId, limit = 50) {
  const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
  if (!match) throw notFound('Match');

  const settled = { matchId, status: { in: ['WON', 'LOST'] } };
  const totals = await prisma.prediction.groupBy({
    by: ['userId'],
    where: settled,
    _sum: { points: true },
    _count: { _all: true },
    orderBy: [{ _sum: { points: 'desc' } }, { userId: 'asc' }],
    take: limit,
  });
  if (totals.length === 0) return [];

  const userIds = totals.map((t) => t.userId);
  const [won, users] = await Promise.all([
    prisma.prediction.groupBy({
      by: ['userId'],
      where: { matchId, status: 'WON', userId: { in: userIds } },
      _count: { _all: true },
    }),
    prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }),
  ]);
  const wonBy = new Map(won.map((w) => [w.userId, w._count._all]));
  const nameBy = new Map(users.map((u) => [u.id, u.name]));

  let prevPoints = null;
  let prevRank = 0;
  return totals.map((t, i) => {
    const points = t._sum.points ?? 0;
    const rank = points === prevPoints ? prevRank : i + 1;
    prevPoints = points;
    prevRank = rank;
    return {
      rank,
      userId: t.userId,
      name: publicName(nameBy.get(t.userId) ?? 'unknown'),
      points,
      correct: wonBy.get(t.userId) ?? 0,
      total: t._count._all,
    };
  });
}
