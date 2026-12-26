import { randomInt } from 'node:crypto';
import { PREDICTION_BUCKETS, bucketForRuns, inningsNumberOf, scorePrediction } from '@krikbuzz/shared';
import { TEAMS, applyOutcome, createInitialState, stepDelivery } from '../engine/index.js';
import { notFound } from '../lib/errors.js';
import { publishBall } from '../lib/events.js';
import { prisma } from '../lib/prisma.js';
import { storeCommentary } from './ai.service.js';
import { toBallEvent } from './mappers.js';

/**
 * Generates and persists the next simulated delivery for a match.
 *
 * Concurrency: the match row is locked (SELECT ... FOR UPDATE) for the whole transaction, so
 * concurrent callers (demo runner, /simulate, other instances) are serialised and `seq` is
 * gapless and strictly increasing; commit order therefore equals seq order, so readers never
 * see seq N+1 before seq N. @@unique([matchId, seq]) is the backstop.
 * Events are published only after the transaction commits.
 */
export async function appendNextDelivery(matchId, { outcome } = {}) {
  const event = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw`SELECT id FROM matches WHERE id = ${matchId} FOR UPDATE`;
    if (locked.length === 0) throw notFound('Match');

    const match = await tx.match.findUniqueOrThrow({ where: { id: matchId } });
    let state = match.engineState ?? null;

    if (!state || state.status === 'complete') {
      // First ever delivery, or the previous round finished: start a fresh round.
      state = createInitialState({
        round: state ? state.round + 1 : 1,
        seed: randomInt(1, 2 ** 31 - 1),
        oversPerInnings: match.oversPerInnings,
      });
    }

    // `outcome` injects a fixed result (tests); otherwise the persisted RNG decides.
    const { draft, next } = outcome ? applyOutcome(state, outcome) : stepDelivery(state);
    const seq = match.lastSeq + 1;
    const inningsNumber = inningsNumberOf(draft.round, draft.innings);
    const bowlingTeam = TEAMS.find((t) => t.name !== draft.battingTeam).name;
    const inningsStatus = draft.inningsEnded ? 'COMPLETED' : 'IN_PROGRESS';

    const innings = await tx.innings.upsert({
      where: { matchId_inningsNumber: { matchId, inningsNumber } },
      create: {
        matchId,
        inningsNumber,
        battingTeam: draft.battingTeam,
        bowlingTeam,
        target: draft.target,
        totalRuns: draft.scoreAfter.runs,
        wickets: draft.scoreAfter.wickets,
        legalBalls: draft.scoreAfter.legalBalls,
        status: inningsStatus,
      },
      update: {
        totalRuns: draft.scoreAfter.runs,
        wickets: draft.scoreAfter.wickets,
        legalBalls: draft.scoreAfter.legalBalls,
        status: inningsStatus,
      },
    });

    const row = await tx.ball.create({
      data: {
        matchId,
        inningsId: innings.id,
        inningsNumber,
        seq,
        overNumber: draft.over,
        ballNumber: draft.ball,
        batter: draft.batter,
        nonStriker: draft.nonStriker,
        bowler: draft.bowler,
        batterRuns: draft.runsOffBat,
        extraRuns: draft.extraRuns,
        extraType: draft.extraType,
        byeRuns: draft.byeRuns,
        legByeRuns: draft.legByeRuns,
        freeHit: draft.freeHit,
        totalRuns: draft.totalRuns,
        wicket: draft.wicket !== null,
        wicketType: draft.wicket?.kind ?? null,
        playerOut: draft.wicket?.playerOut ?? null,
        isLegal: draft.isLegal,
        isBoundary: draft.isBoundary,
        commentary: draft.commentary,
        battingTeam: draft.battingTeam,
        scoreRuns: draft.scoreAfter.runs,
        scoreWickets: draft.scoreAfter.wickets,
        scoreLegalBalls: draft.scoreAfter.legalBalls,
        target: draft.target,
        inningsEnded: draft.inningsEnded,
        result: draft.result,
      },
    });

    await tx.match.update({
      where: { id: matchId },
      data: {
        lastSeq: seq,
        // once a round is complete, stay on its last innings until the next round starts
        currentInnings: next.status === 'complete' ? inningsNumber : inningsNumberOf(next.round, next.innings),
        status: next.status === 'complete' ? 'COMPLETED' : 'LIVE',
        engineState: next,
      },
    });

    // An over is settled when its sixth legal ball is bowled, or when the innings ends inside it.
    if ((draft.isLegal && draft.ball === 6) || draft.inningsEnded) {
      await settleOverPredictions(tx, matchId, inningsNumber, draft.over);
    }
    // Overs that can no longer be bowled are voided, not left pending.
    if (draft.inningsEnded) {
      await tx.prediction.updateMany({ where: { matchId, innings: inningsNumber, over: { gt: draft.over }, status: 'PENDING' }, data: { status: 'VOID' } });
    }

    return toBallEvent(row);
  });

  publishBall(event);
  void storeCommentary(event);
  return event;
}

/** Scores every PENDING prediction for a finished over using the real runs recorded for it. */
async function settleOverPredictions(tx, matchId, inningsNumber, overNumber) {
  const agg = await tx.ball.aggregate({
    where: { matchId, inningsNumber, overNumber },
    _sum: { totalRuns: true },
  });
  const actual = bucketForRuns(agg._sum.totalRuns ?? 0);
  const pending = { matchId, innings: inningsNumber, over: overNumber, status: 'PENDING' };

  // WON means the exact bucket. An adjacent guess is LOST but still earns points.
  for (const bucket of PREDICTION_BUCKETS) {
    await tx.prediction.updateMany({
      where: { ...pending, bucket },
      data: { status: bucket === actual ? 'WON' : 'LOST', points: scorePrediction(bucket, actual) },
    });
  }
}

/**
 * Deliveries with seq > since, ascending. Fetches limit+1 rows to know whether more exist:
 * clients continue with since=nextSince, so no delivery is ever skipped.
 */
export async function getBallsSince(matchId, since, limit) {
  const match = await prisma.match.findUnique({ where: { id: matchId }, select: { lastSeq: true } });
  if (!match) throw notFound('Match');

  const rows = await prisma.ball.findMany({
    where: { matchId, seq: { gt: since } },
    orderBy: { seq: 'asc' },
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  return {
    balls: page.map(toBallEvent),
    hasMore: rows.length > limit,
    nextSince: page.length ? page[page.length - 1].seq : since,
    lastSeq: match.lastSeq,
  };
}
