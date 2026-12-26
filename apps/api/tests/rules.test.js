import { describe, expect, it } from 'vitest';
import { applyOutcome, createInitialState } from '../src/engine/index.js';

const fresh = (extra) => ({ ...createInitialState({ round: 1, seed: 1, oversPerInnings: 20 }), ...extra });
const runOut = (out, end) => ({ kind: 'run_out', out, ...(end && { end }) });
const ends = (s) => [s.striker, s.nonStriker];

describe('run outs with completed runs', () => {
  // openers are 0 (striker) and 1; the incoming batter is 2
  it.each([
    ['striker', 'strikers', [2, 1]], ['striker', 'bowlers', [1, 2]],
    ['nonStriker', 'strikers', [2, 0]], ['nonStriker', 'bowlers', [0, 2]],
  ])('%s out at the %s end', (out, end, expected) => {
    for (const runsOffBat of [0, 1, 2]) {
      const { draft, next } = applyOutcome(fresh(), { kind: 'legal', runsOffBat, wicket: runOut(out, end) });
      expect(ends(next)).toEqual(expected);
      expect([draft.runsOffBat, draft.extraRuns, next.runs, next.wickets]).toEqual([runsOffBat, 0, runsOffBat, 1]);
    }
  });
  it('swaps ends afterwards when it is the last ball of the over', () => {
    const { next } = applyOutcome(fresh({ legalBalls: 5 }), { kind: 'legal', runsOffBat: 1, wicket: runOut('striker', 'strikers') });
    expect(ends(next)).toEqual([1, 2]);
  });
  it('attributes runs to byes and wides', () => {
    const bye = applyOutcome(fresh(), { kind: 'legal_extra', extraType: 'bye', runs: 1, wicket: runOut('striker') }).draft;
    expect([bye.runsOffBat, bye.byeRuns, bye.totalRuns]).toEqual([0, 1, 1]);
    const wide = applyOutcome(fresh(), { kind: 'wide', additionalRuns: 1, wicket: runOut('nonStriker') }).draft;
    expect([wide.extraType, wide.extraRuns, wide.isLegal]).toEqual(['wide', 2, false]);
  });
  it('rejects a run out on a boundary and adds no batter after the tenth wicket', () => {
    expect(() => applyOutcome(fresh(), { kind: 'legal', runsOffBat: 4, wicket: runOut('striker') })).toThrow();
    const { next, draft } = applyOutcome(fresh({ wickets: 9 }), { kind: 'legal', runsOffBat: 1, wicket: runOut('striker') });
    expect([draft.inningsEnded, draft.totalRuns, next.innings, next.target]).toEqual([true, 1, 2, 2]);
  });
});

describe('byes and leg byes off a no-ball', () => {
  it.each([['bye', 'byeRuns'], ['leg_bye', 'legByeRuns']])('records %s separately from the penalty', (extraType, field) => {
    const { draft, next } = applyOutcome(fresh(), { kind: 'no_ball', runsOffBat: 0, extraType, runs: 1 });
    expect([draft.extraType, draft.extraRuns, draft[field], draft.runsOffBat, next.legalBalls]).toEqual(['no_ball', 2, 1, 0, 0]);
    expect(ends(next)).toEqual([1, 0]);
  });
  it('rejects bat runs together with byes', () => {
    expect(() => applyOutcome(fresh(), { kind: 'no_ball', runsOffBat: 1, extraType: 'bye', runs: 1 })).toThrow();
  });
});

describe('free hit', () => {
  const noBall = { kind: 'no_ball', runsOffBat: 0 };
  const hit = () => applyOutcome(fresh(), noBall).next;
  const dot = { kind: 'legal', runsOffBat: 0 };
  it('starts after a no-ball, survives a wide or another no-ball, ends on a legal ball', () => {
    expect(applyOutcome(fresh(), noBall).draft.freeHit).toBe(false);
    for (const o of [{ kind: 'wide', additionalRuns: 0 }, noBall]) expect(applyOutcome(hit(), o).next.freeHit).toBe(true);
    const played = applyOutcome(hit(), dot);
    expect([played.draft.freeHit, played.next.freeHit]).toEqual([true, false]);
  });
  it.each(['bowled', 'caught', 'lbw', 'stumped'])('does not allow %s', (kind) => {
    const { draft, next } = applyOutcome(hit(), { ...dot, wicket: { kind, out: 'striker' } });
    expect([draft.wicket, next.wickets, ...ends(next)]).toEqual([null, 0, 0, 1]);
  });
  it('ignores a stumping off a wide but allows a run out', () => {
    expect(applyOutcome(hit(), { kind: 'wide', additionalRuns: 0, stumped: true }).next.wickets).toBe(0);
    expect(applyOutcome(hit(), { ...dot, wicket: runOut('striker') }).next.wickets).toBe(1);
  });
  it('does not carry into the next innings', () => {
    expect(applyOutcome(fresh({ wickets: 9 }), { ...noBall, wicket: runOut('striker') }).next.freeHit).toBe(false);
  });
});
