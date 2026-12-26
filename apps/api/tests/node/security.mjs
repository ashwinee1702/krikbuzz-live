import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatDecision, createCommentaryStore, publicName } from '../../src/ai/features.js';
import { createGemini } from '../../src/ai/gemini.js';
import { createProxyTrust } from '../../src/lib/clientIp.js';
import { proxy, signIn } from '../../../web/src/lib/session.js';

const req = (method, headers = {}) => new Request('http://web/api', { method, headers: { host: 'web', ...headers } });
const jar = { get: () => undefined, set() {}, delete() {} };

test('web proxy refuses cross-site writes, anonymous writes and unlisted paths', async () => {
  for (const origin of ['http://evil', 'null']) {
    assert.equal((await signIn(req('POST', { origin }), jar)).status, 403);
    assert.equal((await proxy(req('POST', { origin }), jar, ['demo', 'chat'])).status, 403);
  }
  assert.equal((await proxy(req('POST'), jar, ['demo', 'chat'])).status, 401);
  assert.equal((await proxy(req('GET'), jar, ['demo', 'secrets'])).status, 404);
});
test('forwarded addresses are believed only from trusted proxies', () => {
  const { clientIp } = createProxyTrust('10.0.0.1');
  assert.equal(clientIp('8.8.8.8', '1.1.1.1'), '8.8.8.8');
  assert.equal(clientIp('10.0.0.1', '1.1.1.1, 2.2.2.2'), '2.2.2.2');
});
test('chat fails closed without AI and abusive names are masked', async () => {
  const down = { generate: async () => { throw new Error('down'); } };
  assert.equal((await chatDecision('who is that guy', down)).status, 503);
  assert.equal((await chatDecision('great shot', down)).status, 201);
  assert.equal((await chatDecision('kys', down)).status, 422);
  assert.equal(publicName('a.s.s.h.o.l.e'), 'Fan');
});
test('Gemini retries are bounded and a 429 pauses calls', async () => {
  for (const [status, expected] of [[503, 3], [429, 1]]) {
    let calls = 0;
    const ai = createGemini({ apiKey: 'k', retries: 2, log() {}, sleep: async () => {}, fetchImpl: async () => (calls++, { ok: false, status }) });
    await assert.rejects(ai.generate({ system: 's', input: {} }));
    assert.equal(calls, expected);
  }
});
test('a failed commentary write never rejects into the delivery path', async () => {
  const warn = console.warn;
  console.warn = () => {};
  const store = createCommentaryStore({ db: { ball: { findUnique: async () => { throw new Error('db'); } } }, ai: {}, players: [] });
  await assert.doesNotReject(store({ matchId: 'm', seq: 1 }));
  console.warn = warn;
});
