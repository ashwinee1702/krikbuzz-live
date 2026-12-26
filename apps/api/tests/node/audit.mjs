import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyOutcome, createInitialState, stepDelivery } from '../../src/engine/index.js';
import { createHub } from '../../src/ws/hub.js';
import { createRedisLayer } from '../../src/lib/redisLayer.js';
import { RuleBasedProvider } from '../../src/ai/provider.js';
import { buildScorecard } from '../../../web/src/lib/scorecard.js';
import { createStreamClient } from '../../../web/src/lib/streamClient.js';

const start = (seed = 1) => createInitialState({ round: 1, seed, oversPerInnings: 2 });
const tick = () => new Promise((r) => setTimeout(r, 20));

test('wide, no-ball, free hit and run out', () => {
  let { draft, next } = applyOutcome(start(), { kind: 'wide', additionalRuns: 1 });
  assert.deepEqual([draft.totalRuns, next.legalBalls, next.striker], [2, 0, 1]);
  ({ next } = applyOutcome(start(), { kind: 'no_ball', runsOffBat: 0 }));
  ({ draft, next } = applyOutcome(next, { kind: 'legal', runsOffBat: 0, wicket: { kind: 'bowled', out: 'striker' } }));
  assert.equal(draft.wicket, null);
  ({ next } = applyOutcome(start(), { kind: 'legal', runsOffBat: 1, wicket: { kind: 'run_out', out: 'nonStriker', end: 'bowlers' } }));
  assert.deepEqual([next.striker, next.nonStriker, next.runs], [0, 2, 1]);
});

test('scorecard agrees with the engine over 200 seeded rounds', () => {
  for (let seed = 1; seed <= 200; seed++) {
    let state = start(seed);
    const balls = [];
    while (state.status !== 'complete') {
      const { draft, next } = stepDelivery(state);
      balls.push({ ...draft, seq: balls.length + 1 });
      state = next;
      const card = buildScorecard(balls);
      const x = card.extras;
      assert.equal(card.batting.reduce((n, p) => n + p.runs, 0) + x.wides + x.noBalls + x.byes + x.legByes, draft.scoreAfter.runs);
      assert.equal(card.partnerships.reduce((n, p) => n + p.runs, 0), draft.scoreAfter.runs);
      assert.equal(card.complete, true);
    }
  }
});

test('partial history is flagged when the missing delivery was a wide', () => {
  const a = applyOutcome(start(), { kind: 'wide', additionalRuns: 0 });
  const b = applyOutcome(a.next, { kind: 'legal', runsOffBat: 0 });
  assert.equal(buildScorecard([{ ...b.draft, seq: 2 }]).complete, false);
});

test('hub replays missed balls in order across pages', async () => {
  const sent = [];
  const all = [1, 2, 3, 4, 5].map((seq) => ({ seq }));
  const hub = createHub({ pageSize: 2, loadBalls: async (_m, since, n) => all.filter((b) => b.seq > since).slice(0, n), loadHeads: async () => [] });
  hub.add({ socket: { readyState: 1, bufferedAmount: 0, send: (d) => sent.push(JSON.parse(d).ball.seq) }, matchId: 'm', cursor: 2, head: 5 });
  await tick();
  assert.deepEqual(sent, [3, 4, 5]);
});

test('client reconnects from the last seq after a gap and drops duplicates', async () => {
  const urls = [], got = [];
  let socket;
  class Fake { constructor(u) { urls.push(u); socket = this; } close() {} }
  const client = createStreamClient({ url: (s) => s, since: 0, baseDelayMs: 1, onBall: (b) => got.push(b.seq), WebSocketImpl: Fake });
  for (const seq of [1, 1, 3]) socket.onmessage?.({ data: JSON.stringify({ type: 'ball', ball: { seq } }) });
  await tick();
  client.stop();
  assert.deepEqual([got, urls], [[1], [0, 1]]);
});

test('a delivery is still written while Redis is down', async () => {
  process.env.REDIS_URL = 'redis://unreachable';
  const written = [];
  const tx = {
    $queryRaw: async () => [{ id: 'm' }],
    match: { findUniqueOrThrow: async () => ({ lastSeq: 0, oversPerInnings: 2, engineState: start() }), update: async () => {} },
    innings: { upsert: async () => ({ id: 'i' }) },
    ball: { create: async ({ data }) => (written.push(data), { ...data, createdAt: new Date() }) },
  };
  globalThis.fakePrisma = { $transaction: (fn) => fn(tx) };
  const { appendNextDelivery } = await import('../../src/services/ball.service.js');
  const event = await appendNextDelivery('m', { outcome: { kind: 'legal', runsOffBat: 1 } });
  assert.deepEqual([event.seq, written.length], [1, 1]);
});

test('Redis publish failure resolves false; limiter hit returns null', async () => {
  const fail = async () => { throw new Error('down'); };
  const fake = { isReady: true, on() {}, connect: async () => {}, subscribe: async () => {}, publish: fail, eval: fail, duplicate() { return this; } };
  const layer = createRedisLayer({ url: 'redis://x', loadClient: async () => () => fake });
  await layer.start();
  assert.equal(await layer.publish('ball', {}), false);
  assert.equal(await layer.hit('k', 1000), null);
});

test('rule-based Ask answers who is batting with the score line', async () => {
  const r = await new RuleBasedProvider().answer('Who is batting?', { scoreLine: 'Hawks 1/0', recentCommentary: [] });
  assert.equal(r.answer, 'Hawks 1/0.');
});
