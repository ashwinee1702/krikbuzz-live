import { test, expect } from 'vitest';
import { applyOutcome, createInitialState, stepDelivery } from '../src/engine/index.js';
import { isAbusiveName } from '../src/ai/features.js';
import { createBudget } from '../src/lib/localBudget.js';

test('invariants hold over many simulated rounds', () => {
  const problems = new Set();
  let balls = 0;
  for (let seed = 1; seed <= 500; seed++) {
    let s = createInitialState({ round: 1 + (seed % 2), seed, oversPerInnings: 20 });
    let runs = 0, legal = 0, wickets = 0;
    while (s.status !== 'complete') {
      const { draft: d, next } = stepDelivery(s);
      balls++;
      runs += d.totalRuns;
      legal += d.isLegal ? 1 : 0;
      wickets += d.wicket ? 1 : 0;
      const a = d.scoreAfter;
      if (a.runs !== runs || a.legalBalls !== legal || a.wickets !== wickets) problems.add('score');
      if (d.totalRuns !== d.runsOffBat + d.extraRuns) problems.add('extras');
      if (['wide', 'no_ball'].includes(d.extraType) && d.isLegal) problems.add('legality');
      if (wickets > 10 || legal > 120) problems.add('limits');
      if (!d.inningsEnded && next.striker === next.nonStriker) problems.add('batters');
      if (d.inningsEnded) { runs = 0; legal = 0; wickets = 0; }
      s = next;
    }
  }
  expect([...problems]).toEqual([]);
  expect(balls > 50000).toBe(true);
});
test('wide and no-ball do not count; odd byes rotate strike', () => {
  const s = createInitialState({ round: 1, seed: 1, oversPerInnings: 20 });
  for (const o of [{ kind: 'wide', additionalRuns: 0 }, { kind: 'no_ball', runsOffBat: 0 }]) {
    const { next } = applyOutcome(s, o);
    expect([next.runs, next.legalBalls, next.striker]).toEqual([1, 0, 0]);
  }
  for (const extraType of ['bye', 'leg_bye']) {
    const { next } = applyOutcome(s, { kind: 'legal_extra', extraType, runs: 1 });
    expect([next.runs, next.legalBalls, next.striker]).toEqual([1, 1, 1]);
  }
});
test('name evasions and public AI budget', () => {
  for (const n of ['f.u.c.k', 'F u c k you', 'sh1t head']) expect(isAbusiveName(n)).toBe(true);
  for (const n of ['M S Dhoni', 'A B de Villiers', 'K L Rahul', 'Shital']) expect(isAbusiveName(n)).toBe(false);
  let now = 0;
  const take = createBudget(2, 1000, () => now);
  expect([take(), take(), take()]).toEqual([true, true, false]);
  now = 1000;
  expect(take()).toBe(true);
});
