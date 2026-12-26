import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ipKey } from '../../src/lib/clientIp.js';
import { signOut } from '../../../web/src/lib/session.js';

const read = (path) => readFileSync(new URL(`../../../../${path}`, import.meta.url), 'utf8');

test('IPv6 addresses in one /64 share a rate-limit key; IPv4 is unchanged', () => {
  assert.equal(ipKey('2001:db8:1:2::1'), ipKey('2001:0db8:0001:0002:ffff:ffff:ffff:ffff'));
  assert.notEqual(ipKey('2001:db8:1:2::1'), ipKey('2001:db8:1:3::1'));
  assert.equal(ipKey('::1'), '0:0:0:0::/64');
  assert.equal(ipKey('::ffff:10.0.0.1'), '10.0.0.1');
});
test('logout with the API down clears the cookie and reports revoked: false', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('down'); });
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 60 })).toString('base64url');
  let deleted = false;
  const jar = { get: () => ({ value: JSON.stringify({ token: `h.${payload}.s` }) }), delete: () => { deleted = true; } };
  const res = await signOut(new Request('http://web/x', { method: 'DELETE', headers: { host: 'web' } }), jar);
  assert.deepEqual([await res.json(), deleted], [{ ok: true, revoked: false }, true]);
});
test('every validated API variable is in .env.example', () => {
  const names = [...read('apps/api/src/config/env.js').matchAll(/^ {4}([A-Z][A-Z_]+):/gm)].map((m) => m[1]);
  const example = read('.env.example');
  const missing = names.filter((n) => !['TRUST_PROXY', 'NODE_ENV', 'PORT'].includes(n) && !new RegExp(`^#? ?${n}=`, 'm').test(example));
  assert.deepEqual(missing, []);
});
