import { TEAMS, bowlersOf } from '../engine/index.js';
import { runRate } from '@krikbuzz/shared';
import { splitInningsNumber } from '@krikbuzz/shared';
import { summarizeState } from '../engine/index.js';

/** DB ball row -> API/WebSocket BallEvent (see the JSDoc typedef in @krikbuzz/shared). */
export function toBallEvent(b) {
  const { round, innings } = splitInningsNumber(b.inningsNumber);
  return {
    matchId: b.matchId,
    seq: b.seq,
    round,
    innings,
    over: b.overNumber,
    ball: b.ballNumber,
    isLegal: b.isLegal,
    battingTeam: b.battingTeam,
    batter: b.batter,
    nonStriker: b.nonStriker,
    bowler: b.bowler,
    runsOffBat: b.batterRuns,
    extraType: b.extraType,
    extraRuns: b.extraRuns,
    totalRuns: b.totalRuns,
    isBoundary: b.isBoundary,
    wicket: b.wicket && b.wicketType && b.playerOut ? { kind: b.wicketType, playerOut: b.playerOut } : null,
    byeRuns: b.byeRuns,
    legByeRuns: b.legByeRuns,
    freeHit: b.freeHit,
    bowlingTeam: TEAMS.find((t) => t.name !== b.battingTeam)?.name ?? null,
    commentary: b.commentary,
    commentarySource: 'deterministic',
    scoreAfter: { runs: b.scoreRuns, wickets: b.scoreWickets, legalBalls: b.scoreLegalBalls, runRate: runRate(b.scoreRuns, b.scoreLegalBalls) },
    target: b.target,
    inningsEnded: b.inningsEnded,
    result: b.result,
    createdAt: b.createdAt.toISOString(),
  };
}

export function toMatchSummary(m) {
  const state = m.engineState ?? null;
  return {
    atCrease: atCrease(m),
    id: m.id,
    name: m.name,
    status: m.status,
    currentInnings: m.currentInnings,
    round: state?.round ?? 1,
    lastSeq: m.lastSeq,
    result: m.balls?.[0]?.result ?? null,
    ...summarizeState(state),
  };
}

/** Who is in the middle now (after the last delivery), from the persisted simulator state. */
function atCrease({ engineState: s, oversPerInnings }) {
  if (!s) return null;
  const [bat, bowl] = [TEAMS[s.battingIdx], TEAMS[s.battingIdx === 0 ? 1 : 0]];
  return { striker: bat.players[s.striker], nonStriker: bat.players[s.nonStriker], bowler: bowlersOf(bowl)[s.bowlerIdx], oversPerInnings };
}
