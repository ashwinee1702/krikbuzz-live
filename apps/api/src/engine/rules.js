import { formatOvers } from '@krikbuzz/shared';
import { Rng } from './rng.js';
import { BOWLERS_PER_TEAM, TEAMS, bowlersOf } from './teams.js';

const isBoundaryRuns = (n) => n === 4 || n === 6;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function createInitialState(opts) {
  return {
    round: opts.round,
    innings: 1,
    status: 'in_progress',
    battingIdx: ((opts.round - 1) % 2),
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    striker: 0,
    nonStriker: 1,
    nextBatter: 2,
    bowlerIdx: 0,
    target: null,
    oversPerInnings: opts.oversPerInnings,
    freeHit: false,
    rng: opts.seed | 0,
  };
}

/** Randomly chooses what happens on the next delivery (T20-flavoured probabilities). */
export function sampleOutcome(rng) {
  const type = rng.weighted([
    ['legal', 925],
    ['wide', 40],
    ['no_ball', 15],
    ['extra', 20],
  ]);
  switch (type) {
    case 'wide':
      return {
        kind: 'wide',
        additionalRuns: rng.weighted([[0, 88], [1, 6], [4, 6]]),
        stumped: rng.next() < 0.04,
      };
    case 'no_ball': {
      const o = { kind: 'no_ball', runsOffBat: rng.weighted([[0, 30], [1, 30], [2, 8], [4, 20], [6, 12]]) };
      if (o.runsOffBat === 0 && rng.next() < 0.3)
        Object.assign(o, { extraType: rng.weighted([['bye', 1], ['leg_bye', 1]]), runs: rng.weighted([[1, 70], [2, 20], [4, 10]]) });
      return withRunOut(rng, o, 0.02);
    }
    case 'extra':
      return withRunOut(rng, {
        kind: 'legal_extra',
        extraType: rng.weighted([['bye', 1], ['leg_bye', 1]]),
        runs: rng.weighted([[1, 60], [2, 25], [4, 15]]),
      }, 0.03);
    default: {
      if (rng.next() < 0.045) {
        const kind = rng.weighted([['caught', 50], ['bowled', 22], ['lbw', 12], ['run_out', 8], ['stumped', 8]]);
        if (kind !== 'run_out') return { kind: 'legal', runsOffBat: 0, wicket: { kind, out: 'striker' } };
        return withRunOut(rng, { kind: 'legal', runsOffBat: rng.weighted([[0, 50], [1, 38], [2, 12]]) }, 1);
      }
      return { kind: 'legal', runsOffBat: rng.weighted([[0, 36], [1, 30], [2, 9], [3, 1], [4, 13], [6, 8]]) };
    }
  }
}

/** Sometimes adds a run out; boundaries are never run, so they cannot have one. */
function withRunOut(rng, o, chance) {
  if ([o.runsOffBat, o.runs].some(isBoundaryRuns) || rng.next() >= chance) return o;
  const pick = (a, b) => rng.weighted([[a, 1], [b, 1]]);
  return { ...o, wicket: { kind: 'run_out', out: pick('striker', 'nonStriker'), end: pick('strikers', 'bowlers') } };
}

/**
 * Pure scoring function: applies one outcome to a state.
 *
 * Simplifications (documented in DATABASE.md): no penalty-run awards, overthrows, short runs,
 * retirements or obstructing-the-field; batters never cross on a catch.
 */
const BAT_RUNS = [0, 1, 2, 3, 4, 6];
const DISMISSALS = ['bowled', 'caught', 'lbw', 'run_out', 'stumped'];
const MAX_WICKETS = 10;

export function validateOutcome(o) {
  const fail = (why) => { throw new Error(`Invalid outcome: ${why}`); };
  const range = (n) => Number.isInteger(n) && n >= 0 && n <= 4;
  if (o.kind === 'legal' || o.kind === 'no_ball') {
    if (!BAT_RUNS.includes(o.runsOffBat)) fail('runs off the bat');
  } else if (o.kind === 'legal_extra') {
    if (!['bye', 'leg_bye'].includes(o.extraType) || !range(o.runs) || o.runs === 0) fail('bye or leg bye');
  } else if (o.kind === 'wide') {
    if (!range(o.additionalRuns)) fail('wide runs');
  } else fail('unknown kind');
  if (o.kind === 'no_ball' && o.extraType !== undefined) {
    if (!['bye', 'leg_bye'].includes(o.extraType) || !range(o.runs) || o.runs === 0) fail('bye or leg bye');
    if (o.runsOffBat !== 0) fail('runs cannot be both off the bat and byes');
  }
  const w = o.wicket;
  if (w) {
    if (!DISMISSALS.includes(w.kind)) fail('dismissal type');
    if (!['striker', 'nonStriker'].includes(w.out)) fail('dismissed batter');
    if (w.end !== undefined && !['strikers', 'bowlers'].includes(w.end)) fail('end');
    if (w.kind === 'run_out') {
      if ([o.runsOffBat, o.runs, o.additionalRuns].some((n) => n === 4 || n === 6)) fail('no run out on a boundary');
    } else {
      if (o.kind !== 'legal') fail('only a run out is possible off a no-ball, wide, bye or leg bye');
      if (w.out !== 'striker') fail('only a run out removes the non-striker');
      if (o.runsOffBat !== 0) fail('only a run out can follow completed runs');
    }
  }
}

/** Adds the delivery to the innings score. */
export function applyScore(s, totalRuns, isLegal) {
  s.runs += totalRuns;
  if (isLegal) s.legalBalls += 1;
}

const swapEnds = (s) => { [s.striker, s.nonStriker] = [s.nonStriker, s.striker]; };

/**
 * Counts the wicket and brings the next batter in. Returns the dismissed index.
 * Run out: the new batter goes to the end where the wicket was broken (`wicket.end`), the
 * survivor to the other one. Default: the end the dismissed batter had reached.
 * Other dismissals: the new batter replaces the striker.
 */
export function applyWicket(s, wicket, runningRuns = 0) {
  const outIsStriker = wicket.out === 'striker';
  const outIdx = outIsStriker ? s.striker : s.nonStriker;
  const survivor = outIsStriker ? s.nonStriker : s.striker;
  s.wickets += 1;
  if (s.wickets >= MAX_WICKETS) return outIdx;
  const incoming = s.nextBatter++;
  const reached = outIsStriker !== (runningRuns % 2 === 1) ? 'strikers' : 'bowlers';
  const end = wicket.kind === 'run_out' ? (wicket.end ?? reached) : 'strikers';
  [s.striker, s.nonStriker] = end === 'strikers' ? [incoming, survivor] : [survivor, incoming];
  return outIdx;
}

export function rotateStrike(s, runningRuns) {
  if (runningRuns % 2 === 1) swapEnds(s);
}

export function completeOver(s, isLegal) {
  if (!isLegal || s.legalBalls % 6 !== 0) return;
  swapEnds(s);
  s.bowlerIdx = (s.bowlerIdx + 1) % BOWLERS_PER_TEAM;
}

export const isInningsOver = (s) =>
  s.wickets >= MAX_WICKETS ||
  s.legalBalls >= s.oversPerInnings * 6 ||
  (s.innings === 2 && s.target !== null && s.runs >= s.target);

/** First innings -> set the target and reset for the chase. Second -> round complete. */
export function transitionInnings(s) {
  if (s.innings === 2) { s.status = 'complete'; return; }
  Object.assign(s, {
    target: s.runs + 1, innings: 2, battingIdx: s.battingIdx === 0 ? 1 : 0,
    runs: 0, wickets: 0, legalBalls: 0, freeHit: false, striker: 0, nonStriker: 1, nextBatter: 2, bowlerIdx: 0,
  });
}

export function applyOutcome(state, o) {
  if (state.status === 'complete')
    throw new Error('Round is complete; start a new round');
  validateOutcome(o);
  if (isInningsOver(state))
    throw new Error('Innings has ended');
  const batting = TEAMS[state.battingIdx];
  const bowling = TEAMS[state.battingIdx === 0 ? 1 : 0];
  const bowlers = bowlersOf(bowling);
  const striker = batting.players[state.striker];
  const nonStriker = batting.players[state.nonStriker];
  const bowler = bowlers[state.bowlerIdx];
  const freeHit = state.freeHit === true;
  let runsOffBat = 0;
  let extraType = null;
  let extraRuns = 0;
  let byeRuns = 0;
  let legByeRuns = 0;
  let isLegal = true;
  let runningRuns = 0; // runs physically run (drives where the batters are)
  let wicket = o.wicket ?? (o.kind === 'wide' && o.stumped ? { kind: 'stumped', out: 'striker' } : null);
  // On a free hit only a run out stands.
  if (freeHit && wicket?.kind !== 'run_out') wicket = null;
  const ran = (n) => (isBoundaryRuns(n) ? 0 : n);
  const addByes = (type, n) => {
    if (type === 'bye') byeRuns = n;
    else legByeRuns = n;
  };
  switch (o.kind) {
    case 'legal':
      runsOffBat = o.runsOffBat;
      runningRuns = ran(runsOffBat);
      break;
    case 'legal_extra':
      extraType = o.extraType;
      extraRuns = o.runs;
      addByes(o.extraType, o.runs);
      runningRuns = ran(o.runs);
      break;
    case 'wide':
      isLegal = false;
      extraType = 'wide';
      extraRuns = 1 + (wicket?.kind === 'stumped' ? 0 : o.additionalRuns);
      runningRuns = ran(extraRuns - 1);
      break;
    case 'no_ball': {
      isLegal = false;
      extraType = 'no_ball';
      runsOffBat = o.runsOffBat;
      const byes = o.extraType ? o.runs : 0;
      if (byes) addByes(o.extraType, byes);
      extraRuns = 1 + byes;
      runningRuns = ran(runsOffBat) + ran(byes);
      break;
    }
  }
  const totalRuns = runsOffBat + extraRuns;
  const isBoundary = isBoundaryRuns(runsOffBat);
  const legalBefore = state.legalBalls;
  const s = { ...state };
  applyScore(s, totalRuns, isLegal);
  const playerOut = wicket ? batting.players[applyWicket(s, wicket, runningRuns)] : null;
  if (wicket?.kind !== 'run_out') rotateStrike(s, runningRuns);
  completeOver(s, isLegal);
  s.freeHit = o.kind === 'no_ball' || (freeHit && !isLegal);
  const over = Math.floor(legalBefore / 6);
  const inBefore = legalBefore % 6;
  const ball = isLegal ? inBefore + 1 : inBefore;
  const inningsEnded = isInningsOver(s);
  let result = null;
  let commentary = describe({ o, bowler, striker, playerOut, wicketKind: wicket?.kind ?? null, totalRuns, runsOffBat, extraRuns });
  if (wicket?.kind === 'run_out' && runningRuns) commentary += ` ${plural(runningRuns, 'run')} completed.`;
  if (byeRuns && o.kind === 'no_ball') commentary += ` ${plural(byeRuns, 'bye')}.`;
  if (legByeRuns && o.kind === 'no_ball') commentary += ` ${plural(legByeRuns, 'leg bye')}.`;
  if (freeHit) commentary = `Free hit: ${commentary}`;
  const scoreAfter = { runs: s.runs, wickets: s.wickets, legalBalls: s.legalBalls };
  if (inningsEnded) {
    if (s.innings === 1) {
      commentary += ` End of innings: ${batting.name} ${s.runs}/${s.wickets} (${formatOvers(s.legalBalls)}). ${bowling.name} need ${s.runs + 1} to win.`;
      transitionInnings(s);
    } else {
      const chaseTarget = s.target ?? 0;
      if (s.runs >= chaseTarget)
        result = `${batting.name} won by ${plural(10 - s.wickets, 'wicket')}`;
      else if (s.runs === chaseTarget - 1)
        result = 'Match tied';
      else
        result = `${bowling.name} won by ${plural(chaseTarget - 1 - s.runs, 'run')}`;
      commentary += ` ${result}.`;
      transitionInnings(s);
    }
  }
  const draft = {
    round: state.round,
    innings: state.innings,
    over,
    ball,
    isLegal,
    battingTeam: batting.name,
    batter: striker,
    nonStriker,
    bowler,
    runsOffBat,
    extraType,
    extraRuns,
    byeRuns,
    legByeRuns,
    freeHit,
    totalRuns,
    isBoundary,
    wicket: wicket && playerOut ? { kind: wicket.kind, playerOut } : null,
    commentary,
    scoreAfter,
    target: state.target,
    inningsEnded,
    result,
  };
  return { draft, next: s };
}

/** Samples an outcome using (and advancing) the persisted RNG, then applies it. */
export function stepDelivery(state) {
  const rng = new Rng(state.rng);
  const outcome = sampleOutcome(rng);
  const { draft, next } = applyOutcome(state, outcome);
  next.rng = rng.state;
  return { draft, next };
}

export function summarizeState(state) {
  if (!state)
    return { innings: null, battingTeam: null, runs: null, wickets: null, overs: null, target: null };
  return {
    innings: state.innings,
    battingTeam: TEAMS[state.battingIdx].name,
    runs: state.runs,
    wickets: state.wickets,
    overs: formatOvers(state.legalBalls),
    target: state.target,
  };
}

function describe(a) {
  const { o, bowler, striker, playerOut, wicketKind, runsOffBat, extraRuns } = a;
  if (wicketKind && playerOut) {
    const how = {
      bowled: 'bowled', caught: 'caught', lbw: 'lbw', run_out: 'run out', stumped: 'stumped',
    };
    return `${bowler} to ${striker}, OUT! ${how[wicketKind]}. ${playerOut} departs.`;
  }
  switch (o.kind) {
    case 'wide':
      return extraRuns > 1 ? `${bowler} strays wide; ${plural(extraRuns, 'run')} added.` : `${bowler} bowls a wide.`;
    case 'no_ball':
      return runsOffBat === 0 ? `No-ball from ${bowler}.` : `No-ball from ${bowler}, and ${striker} hits ${plural(runsOffBat, 'run')}.`;
    case 'legal_extra':
      return `${plural(extraRuns, o.extraType === 'bye' ? 'bye' : 'leg bye')} past ${striker}.`;
    default:
      if (runsOffBat === 0)
        return `${bowler} to ${striker}, no run.`;
      if (runsOffBat === 4)
        return `${bowler} to ${striker}, FOUR!`;
      if (runsOffBat === 6)
        return `${bowler} to ${striker}, SIX!`;
      return `${bowler} to ${striker}, ${plural(runsOffBat, 'run')}.`;
  }
}
