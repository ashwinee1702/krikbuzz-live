import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rankingRow } from '../../src/services/rankingRow.js';

test('splits settled predictions and computes accuracy', () => {
  const r = rankingRow({ rank: 1, userId: 'u', points: 25, exact: 2, adjacent: 1, settled: 4 }, 'A');
  assert.equal(r.incorrect, 1);
  assert.equal(r.accuracy, 0.5);
});
test('no settled predictions does not divide by zero', () => {
  assert.equal(rankingRow({ exact: 0, adjacent: 0, settled: 0 }, 'A').accuracy, null);
});
