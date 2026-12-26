/** Derives the current innings card from ball events. complete=false if early balls are missing. */
export function buildScorecard(events) {
  const sorted = [...new Map(events.map((b) => [b.seq, b])).values()].sort((a, b) => a.seq - b.seq);
  const last = sorted.at(-1);
  if (!last) return null;
  const balls = sorted.filter((b) => b.round === last.round && b.innings === last.innings);
  const batting = new Map(), bowling = new Map(), overs = new Map();
  let partnership = { runs: 0, balls: 0 };
  const partnerships = [];
  const extras = { wides: 0, noBalls: 0, byes: 0, legByes: 0 };
  const batter = (name) => batting.get(name) ?? batting.set(name, { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null }).get(name);
  for (const b of balls) {
    const a = batter(b.batter);
    batter(b.nonStriker);
    const w = bowling.get(b.bowler) ?? bowling.set(b.bowler, { name: b.bowler, balls: 0, runs: 0, wickets: 0 }).get(b.bowler);
    a.runs += b.runsOffBat;
    if (b.extraType !== 'wide') a.balls++;
    if (b.isBoundary && b.runsOffBat === 4) a.fours++;
    if (b.isBoundary && b.runsOffBat === 6) a.sixes++;
    if (b.isLegal) { w.balls++; partnership.balls++; }
    w.runs += b.totalRuns - b.byeRuns - b.legByeRuns;
    partnership.runs += b.totalRuns;
    if (b.extraType === 'wide') extras.wides += b.extraRuns;
    if (b.extraType === 'no_ball') extras.noBalls += b.extraRuns - b.byeRuns - b.legByeRuns;
    extras.byes += b.byeRuns;
    extras.legByes += b.legByeRuns;
    overs.set(b.over, [...(overs.get(b.over) ?? []), b]);
    if (b.wicket) {
      batter(b.wicket.playerOut).out = b.wicket.kind === 'run_out' ? 'run out' : `${b.wicket.kind} b ${b.bowler}`;
      partnerships.push(partnership);
      if (b.wicket.kind !== 'run_out') w.wickets++;
      partnership = { runs: 0, balls: 0 };
    }
  }
  const fallOfWickets = balls.filter((b) => b.wicket).map((b) => ({ wicket: b.scoreAfter.wickets, runs: b.scoreAfter.runs, player: b.wicket.playerOut, over: `${b.over}.${b.ball}` }));
  for (const list of overs.values()) {
    const maiden = list.filter((b) => b.isLegal).length === 6 && list.every((b) => b.totalRuns - b.byeRuns - b.legByeRuns === 0);
    const w = bowling.get(list[0].bowler);
    w.maidens = (w.maidens ?? 0) + (maiden ? 1 : 0);
  }
  const first = balls[0];
  return { fallOfWickets, // complete only if nothing was scored, bowled or lost before the first loaded delivery
  complete: first.scoreAfter.runs === first.totalRuns && first.scoreAfter.legalBalls === (first.isLegal ? 1 : 0) && first.scoreAfter.wickets === (first.wicket ? 1 : 0), batting: [...batting.values()], bowling: [...bowling.values()],
    partnership, partnerships: [...partnerships, ...(partnership.balls || partnership.runs ? [partnership] : [])], extras, overs: [...overs].reverse() };
}
/** Runs per 100 balls faced, and runs conceded per six legal balls; a dash before the first ball. */
export const strikeRate = (runs, balls) => (balls ? ((runs * 100) / balls).toFixed(1) : '–');
export const economy = (runs, balls) => (balls ? ((runs * 6) / balls).toFixed(2) : '–');
export const ballLabel = (b) => `${b.wicket ? 'W' : b.totalRuns}${{ wide: 'wd', no_ball: 'nb', bye: 'b', leg_bye: 'lb' }[b.extraType] ?? ''}`;
/** Required run rate, only while chasing. */
export function requiredRate(latest, overs = 20) {
  if (!latest?.target || latest.inningsEnded) return null;
  const left = overs * 6 - latest.scoreAfter.legalBalls;
  return left > 0 ? (Math.max(0, latest.target - latest.scoreAfter.runs) * 6) / left : null;
}
