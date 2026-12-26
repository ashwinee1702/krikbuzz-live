// REAL Redis. Skipped without TEST_REDIS_URL.
import { test, expect } from 'vitest';
import { createRedisLayer } from '../src/lib/redisLayer.js';

test.skipIf(!process.env.TEST_REDIS_URL)('two instances share events and counters', async () => {
  const make = () => createRedisLayer({ url: process.env.TEST_REDIS_URL, prefix: `t${process.pid}`, loadClient: async () => (await import('redis')).createClient });
  const [a, b] = [make(), make()];
  await a.start();
  await b.start();
  const until = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 30)); };
  await until(() => a.status() === 'up' && b.status() === 'up');
  await new Promise((r) => setTimeout(r, 100));
  const got = [];
  b.onRemote((_t, p) => got.push(p.seq));
  await a.publish('ball', { seq: 1 });
  await until(() => got.length);
  const counts = await Promise.all([a, b, a, b].map((x) => x.hit('k', 5000)));
  expect(got).toEqual([1]);
  expect(counts.map((c) => c.count).sort()).toEqual([1, 2, 3, 4]);
  await a.close();
  await b.close();
});

test.skipIf(!process.env.TEST_REDIS_URL)('chat limit is shared across instances (real Redis)', async () => {
  const { createSharedStore } = await import('../src/lib/redisLayer.js');
  const layers = [0, 1].map(() => createRedisLayer({ url: process.env.TEST_REDIS_URL, prefix: `s${process.pid}-${Date.now()}`, loadClient: async () => (await import('redis')).createClient }));
  await Promise.all(layers.map((l) => l.start()));
  for (let i = 0; i < 100 && layers.some((l) => l.status() !== 'up'); i++) await new Promise((r) => setTimeout(r, 30));
  const stores = layers.map((l) => createSharedStore(l, 'chat'));
  stores.forEach((s) => s.init({ windowMs: 10_000 }));
  const hits = await Promise.all(Array.from({ length: 8 }, (_, i) => stores[i % 2].increment('u')));
  expect(hits.filter((h) => h.totalHits <= 5).length).toBe(5);
  await Promise.all(layers.map((l) => l.close()));
});
