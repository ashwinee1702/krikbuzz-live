import { test, expect } from 'vitest';
import { createShutdown } from '../src/lib/shutdown.js';

test('runs once, continues past failures, exits non-zero', async () => {
  const seen = [];
  const stop = createShutdown({ exit: (c) => seen.push(c), steps: [['a', () => { throw new Error('x'); }], ['b', () => seen.push('b')]] });
  await Promise.all([stop('SIGTERM'), stop('SIGINT')]);
  expect(seen).toEqual(['b', 1]);
});
test('a hung step is cut off', async () => {
  const seen = [];
  let release;
  const hung = new Promise((r) => { release = r; });
  const done = createShutdown({ timeoutMs: 10, exit: (c) => seen.push(c), steps: [['hang', () => hung]] })('SIGTERM');
  await new Promise((r) => setTimeout(r, 40));
  expect(seen).toEqual([1]);
  release();
  await done;
});
