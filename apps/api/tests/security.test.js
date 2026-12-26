import { test, expect } from 'vitest';
import { createGemini } from '../src/ai/gemini.js';
import { isAbusiveName } from '../src/ai/features.js';
import { createProxyTrust } from '../src/lib/clientIp.js';
import { bucketForRuns, scorePrediction } from '../../../packages/shared/src/types.js';

test('forwarded headers are believed only from trusted proxies', () => {
  expect(createProxyTrust('').clientIp('203.0.113.9', '1.2.3.4')).toBe('203.0.113.9');
  const t = createProxyTrust('127.0.0.1,10.0.0.0/8');
  expect(t.clientIp('203.0.113.9', '1.2.3.4')).toBe('203.0.113.9'); // direct attacker
  expect(t.clientIp('::ffff:127.0.0.1', '6.6.6.6, 198.51.100.7, 10.0.0.2')).toBe('198.51.100.7'); // forged left entry
  expect(t.clientIp('127.0.0.1', 'junk')).toBe('127.0.0.1');
  for (const bad of ['loopbck', '0.0.0.0/0', '10.0.0.1/']) {
    let threw = false;
    try { createProxyTrust(bad); } catch { threw = true; }
    expect(threw).toBe(true);
  }
});
test('display names', () => {
  for (const n of ['kill yourself', 'Fuck Off', 'k.y.s']) expect(isAbusiveName(n)).toBe(true);
  for (const n of ['Shital Patel', 'Dick Kuyt', "Sean O'Hara", 'Priya']) expect(isAbusiveName(n)).toBe(false);
});
test('prediction buckets and points', () => {
  expect([0, 5, 6, 10, 11].map(bucketForRuns)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+']);
  expect(['0-5', '6-10', '11+'].map((p) => scorePrediction(p, '0-5'))).toEqual([10, 3, 0]);
});
test('backoff grows with jitter; 429 cooldown lasts 60 s', async () => {
  const delays = [];
  let status = 503;
  const g = createGemini({ apiKey: 'k', retries: 2, backoffMs: 500, random: () => 0, log: () => {},
    sleep: async (ms) => delays.push(ms), fetchImpl: async () => ({ ok: false, status }) });
  const ask = () => g.generate({ system: 's', input: {} });
  await expect(ask()).rejects.toThrow('unavailable');
  expect(delays).toEqual([250, 500]);
  const real = Date.now;
  let now = real();
  Date.now = () => now;
  try {
    status = 429;
    await expect(ask()).rejects.toThrow('unavailable');
    now += 59_000;
    await expect(ask()).rejects.toThrow('unavailable');
    expect(g.stats.calls).toBe(4);
    now += 2000;
    await expect(ask()).rejects.toThrow('unavailable');
    expect(g.stats.calls).toBe(5);
  } finally {
    Date.now = real;
  }
});
