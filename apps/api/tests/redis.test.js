// FAKE Redis client: checks this code's logic, not a real Redis server.
import { test, expect } from 'vitest';
import { createRedisLayer, createSharedBudget, createSharedStore } from '../src/lib/redisLayer.js';

function fakeServer() {
  const server = { up: true, subs: [], counts: new Map() };
  const make = () => ({
    get isReady() { return server.up; },
    on() {}, duplicate: make, connect: async () => {}, disconnect: async () => {},
    subscribe: async (_c, fn) => server.subs.push(fn),
    publish: async (_c, raw) => server.subs.forEach((fn) => { fn(raw); fn(raw); }), // duplicated on purpose
    eval: async (_s, { keys: [k] }) => { server.counts.set(k, (server.counts.get(k) ?? 0) + 1); return [server.counts.get(k), 9000]; },
  });
  server.instance = async () => {
    const layer = createRedisLayer({ url: 'redis://fake', loadClient: async () => make });
    await layer.start();
    await new Promise((r) => setImmediate(r));
    return layer;
  };
  return server;
}

test('events reach the other instance once, without echo', async () => {
  const s = fakeServer();
  const [a, b] = [await s.instance(), await s.instance()];
  const got = [];
  a.onRemote(() => got.push('a'));
  b.onRemote((type, p) => got.push(`b:${type}:${p.seq}`));
  await a.publish('ball', { seq: 7 });
  expect(got).toEqual(['b:ball:7']);
});
test('chat limit is shared and atomic per call; outage keeps local count; recovery resumes', async () => {
  const s = fakeServer();
  const stores = [createSharedStore(await s.instance(), 'chat'), createSharedStore(await s.instance(), 'chat')];
  stores.forEach((x) => x.init({ windowMs: 10_000 }));
  const hits = await Promise.all(Array.from({ length: 8 }, (_, i) => stores[i % 2].increment('u')));
  expect(hits.filter((h) => h.totalHits <= 5).length).toBe(5);
  s.up = false;
  expect((await stores[0].increment('u')).totalHits).toBe(5);
  s.up = true;
  expect((await stores[0].increment('u')).totalHits).toBe(9);
});
test('AI budget is shared; outage follows the configured fallback', async () => {
  const s = fakeServer();
  const layers = [await s.instance(), await s.instance()];
  const make = (i, fallback) => createSharedBudget({ redis: layers[i], local: () => true, limit: 3, fallback });
  const takes = [make(0, 'deny'), make(1, 'deny')];
  const results = await Promise.all([0, 1, 0, 1, 0].map((i) => takes[i]()));
  expect(results.filter(Boolean).length).toBe(3);
  s.up = false;
  expect(await takes[0]()).toBe(false);
  expect(await make(0, 'local')()).toBe(true);
  expect(await layers[0].publish('ball', {})).toBe(false);
  expect(layers[0].status()).toBe('down');
});
test('missing client package or no URL degrades safely', async () => {
  const broken = createRedisLayer({ url: 'redis://x', loadClient: async () => { throw new Error('no module'); } });
  await broken.start();
  expect([broken.status(), await broken.hit('k', 1)]).toEqual(['down', null]);
  expect(createRedisLayer({ url: '' }).status()).toBe('disabled');
});
