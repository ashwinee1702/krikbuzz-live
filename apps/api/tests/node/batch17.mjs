import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildScorecard, economy, strikeRate } from '../../../web/src/lib/scorecard.js';
import { applyOutcome, createInitialState } from '../../src/engine/index.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));

test('maiden, fall of wickets, strike rate and economy', () => {
  let state = createInitialState({ round: 1, seed: 1, oversPerInnings: 2 });
  const balls = [0, 0, 0, 0, 0, 0].map((runsOffBat, i) => {
    const { draft, next } = applyOutcome(state, { kind: 'legal', runsOffBat, ...(i === 5 && { wicket: { kind: 'bowled', out: 'striker' } }) });
    state = next;
    return { ...draft, seq: i + 1 };
  });
  const card = buildScorecard(balls);
  assert.equal(card.bowling[0].maidens, 1);
  assert.deepEqual([card.fallOfWickets[0].wicket, card.fallOfWickets[0].runs, card.fallOfWickets[0].over], [1, 0, '0.6']);
  assert.deepEqual([strikeRate(9, 6), economy(9, 6), strikeRate(0, 0)], ['150.0', '9.00', '–']);
});

test('every local import resolves and every package import is declared', () => {
  const walk = (d) => readdirSync(d).flatMap((n) => {
    if (['node_modules', '.next'].includes(n)) return [];
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /\.jsx?$/.test(n) ? [p] : [];
  });
  const problems = [];
  for (const app of ['apps/api', 'apps/web', 'packages/shared']) {
    const pkg = JSON.parse(readFileSync(join(root, app, 'package.json'), 'utf8'));
    const declared = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const file of walk(join(root, app, 'src'))) {
      for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:^import\s[^'"\n]*?|\bfrom\s|\bimport\()\s*'([^'\n]+)'/gm)) {
        if (spec.startsWith('node:')) continue;
        if (spec.startsWith('.') || spec.startsWith('@/')) {
          const base = spec.startsWith('@/') ? join(root, app, 'src', spec.slice(2)) : resolve(dirname(file), spec);
          if (!['', '.js', '.jsx', '/index.js'].some((x) => existsSync(base + x))) problems.push(`${file}: ${spec}`);
        } else {
          const name = spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/');
          if (!declared[name]) problems.push(`${file}: undeclared ${name}`);
        }
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('between demo rounds only the next first over is open', async () => {
  globalThis.fakePrisma = { $transaction: (fn) => fn({
    $queryRaw: async () => [{ status: 'COMPLETED', currentInnings: 2, oversPerInnings: 20 }],
    ball: { findFirst: async () => null },
    prediction: { create: async ({ data }) => data },
  }) };
  const { createPrediction } = await import('../../src/services/prediction.service.js');
  const code = (match, innings, over) => createPrediction('u', match, { innings, over, bucket: '0-5' }).then(() => 'ok', (e) => e.code);
  assert.deepEqual(await Promise.all([code('demo', 3, 0), code('demo', 3, 1), code('demo', 2, 0), code('other', 3, 0)]),
    ['ok', 'MATCH_NOT_LIVE', 'MATCH_NOT_LIVE', 'MATCH_NOT_LIVE']);
});
