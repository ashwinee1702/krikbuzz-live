import { test, expect } from 'vitest';
import { applyOutcome, createInitialState } from '../src/engine/index.js';
import { buildScorecard, requiredRate } from '../../web/src/lib/scorecard.js';

test('card built from engine deliveries matches the score', () => {
  let s = createInitialState({ round: 1, seed: 1, oversPerInnings: 20 });
  const events = [{ kind: 'legal', runsOffBat: 4 }, { kind: 'wide', additionalRuns: 0 }, { kind: 'legal', runsOffBat: 0, wicket: { kind: 'bowled', out: 'striker' } }].map((o, i) => {
    const { draft, next } = applyOutcome(s, o);
    s = next;
    return { ...draft, seq: i + 1 };
  });
  const card = buildScorecard([...events, events[0]]);
  expect([card.complete, card.batting[0].runs, card.batting[0].balls, card.bowling[0].runs, card.bowling[0].wickets]).toEqual([true, 4, 2, 5, 1]);
  expect([card.extras.wides, card.partnerships.length, card.batting[0].out.startsWith('bowled b ')]).toEqual([1, 1, true]);
  expect(requiredRate({ target: 121, scoreAfter: { runs: 1, legalBalls: 0 } })).toBe(6);
});
