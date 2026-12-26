import { describe, expect, it } from 'vitest';
import { TEAMS, applyOutcome, createInitialState, stepDelivery } from '../src/engine/index.js';

const fresh = () => createInitialState({ round: 1, seed: 1, oversPerInnings: 20 });

describe('applyOutcome: strike rotation and over completion', () => {
  it('does not rotate strike on a dot ball', () => {
    const { next } = applyOutcome(fresh(), { kind: 'legal', runsOffBat: 0 });
    expect([next.striker, next.nonStriker]).toEqual([0, 1]);
    expect(next.legalBalls).toBe(1);
  });
  it('rotates strike on odd runs but not on a boundary', () => {
    const one = applyOutcome(fresh(), { kind: 'legal', runsOffBat: 1 }).next;
    expect([one.striker, one.nonStriker]).toEqual([1, 0]);
    const four = applyOutcome(fresh(), { kind: 'legal', runsOffBat: 4 });
    expect([four.next.striker, four.next.nonStriker]).toEqual([0, 1]);
    expect(four.draft.isBoundary).toBe(true);
  });
  it('swaps ends and changes bowler at the end of an over', () => {
    const s = { ...fresh(), legalBalls: 5 };
    const { next, draft } = applyOutcome(s, { kind: 'legal', runsOffBat: 0 });
    expect(next.legalBalls).toBe(6);
    expect([next.striker, next.nonStriker]).toEqual([1, 0]);
    expect(next.bowlerIdx).toBe(1);
    expect(draft.over).toBe(0);
    expect(draft.ball).toBe(6);
  });
  it('single off the last ball of an over leaves the original striker on strike', () => {
    const s = { ...fresh(), legalBalls: 5 };
    const { next } = applyOutcome(s, { kind: 'legal', runsOffBat: 1 });
    expect([next.striker, next.nonStriker]).toEqual([0, 1]);
  });
});

describe('applyOutcome: extras', () => {
  it('wide is not a legal delivery and adds one run', () => {
    const { draft, next } = applyOutcome(fresh(), { kind: 'wide', additionalRuns: 0 });
    expect(draft.isLegal).toBe(false);
    expect(draft.totalRuns).toBe(1);
    expect(draft.extraType).toBe('wide');
    expect(next.legalBalls).toBe(0);
    expect(next.runs).toBe(1);
  });
  it('wide with a boundary is 5 runs and no strike change', () => {
    const { draft, next } = applyOutcome(fresh(), { kind: 'wide', additionalRuns: 4 });
    expect(draft.totalRuns).toBe(5);
    expect(draft.isBoundary).toBe(false);
    expect(next.striker).toBe(0);
  });
  it('no-ball adds a penalty run plus bat runs and is not legal', () => {
    const { draft, next } = applyOutcome(fresh(), { kind: 'no_ball', runsOffBat: 6 });
    expect(draft.totalRuns).toBe(7);
    expect(draft.isBoundary).toBe(true);
    expect(next.legalBalls).toBe(0);
  });
  it('odd byes rotate strike and count as a legal ball', () => {
    const { draft, next } = applyOutcome(fresh(), { kind: 'legal_extra', extraType: 'bye', runs: 1 });
    expect(draft.runsOffBat).toBe(0);
    expect(draft.extraRuns).toBe(1);
    expect(next.legalBalls).toBe(1);
    expect(next.striker).toBe(1);
  });
});

describe('applyOutcome: wickets and innings transitions', () => {
  it('replaces a dismissed striker with the next batter', () => {
    const { draft, next } = applyOutcome(fresh(), {
      kind: 'legal', runsOffBat: 0, wicket: { kind: 'caught', out: 'striker' },
    });
    expect(next.wickets).toBe(1);
    expect(next.striker).toBe(2);
    expect(next.nextBatter).toBe(3);
    expect(draft.wicket).toEqual({ kind: 'caught', playerOut: TEAMS[0].players[0] });
  });
  it('a run-out can dismiss the non-striker', () => {
    const { next, draft } = applyOutcome(fresh(), {
      kind: 'legal', runsOffBat: 0, wicket: { kind: 'run_out', out: 'nonStriker' },
    });
    expect(next.nonStriker).toBe(2);
    expect(draft.wicket?.playerOut).toBe(TEAMS[0].players[1]);
  });
  it('the tenth wicket ends the innings and sets the target', () => {
    const s = { ...fresh(), wickets: 9, nextBatter: 11, runs: 100, legalBalls: 60 };
    const { draft, next } = applyOutcome(s, {
      kind: 'legal', runsOffBat: 0, wicket: { kind: 'bowled', out: 'striker' },
    });
    expect(draft.inningsEnded).toBe(true);
    expect(draft.scoreAfter).toEqual({ runs: 100, wickets: 10, legalBalls: 61 });
    expect(next.innings).toBe(2);
    expect(next.target).toBe(101);
    expect(next.battingIdx).toBe(1);
    expect(next.runs).toBe(0);
  });
  it('completes the match when the chase reaches the target', () => {
    const s = { ...fresh(), innings: 2, battingIdx: 1, target: 10, runs: 5, legalBalls: 20 };
    const { draft, next } = applyOutcome(s, { kind: 'legal', runsOffBat: 6 });
    expect(next.status).toBe('complete');
    expect(draft.result).toBe(`${TEAMS[1].name} won by 10 wickets`);
  });
  it('declares a tie when scores finish level', () => {
    const s = { ...fresh(), innings: 2, battingIdx: 1, target: 10, runs: 9, legalBalls: 119 };
    const { draft } = applyOutcome(s, { kind: 'legal', runsOffBat: 0 });
    expect(draft.result).toBe('Match tied');
  });
  it('refuses to step a completed round', () => {
    expect(() => applyOutcome({ ...fresh(), status: 'complete' }, { kind: 'legal', runsOffBat: 0 })).toThrow();
  });
});

describe('stepDelivery: full simulation invariants', () => {
  for (const seed of [1, 2, 3, 42, 2026]) {
    it(`plays a coherent T20 round (seed ${seed})`, () => {
      let state = createInitialState({ round: 1, seed, oversPerInnings: 20 });
      const perInnings = {
        1: { runs: 0, legal: 0, last: null },
        2: { runs: 0, legal: 0, last: null },
      };
      let steps = 0;
      while (state.status === 'in_progress') {
        const { draft, next } = stepDelivery(state);
        const acc = perInnings[draft.innings];
        acc.runs += draft.totalRuns;
        acc.legal += draft.isLegal ? 1 : 0;
        acc.last = draft;
        expect(draft.totalRuns).toBe(draft.runsOffBat + draft.extraRuns);
        expect(draft.scoreAfter.wickets).toBeLessThanOrEqual(10);
        state = next;
        if (++steps > 1000)
          throw new Error('round did not terminate');
      }
      for (const n of [1, 2]) {
        const acc = perInnings[n];
        expect(acc.legal).toBeLessThanOrEqual(120);
        expect(acc.last.scoreAfter.runs).toBe(acc.runs);
      }
      expect(perInnings[2].last.result).not.toBeNull();
    });
  }
  it('is deterministic and survives a JSON round-trip of the state', () => {
    const a = createInitialState({ round: 1, seed: 7, oversPerInnings: 20 });
    const b = JSON.parse(JSON.stringify(a));
    let sa = a;
    let sb = b;
    for (let i = 0; i < 100; i++) {
      const ra = stepDelivery(sa);
      const rb = stepDelivery(sb);
      expect(ra.draft).toEqual(rb.draft);
      sa = ra.next;
      sb = rb.next;
      if (sa.status === 'complete')
        break;
    }
  });
});
