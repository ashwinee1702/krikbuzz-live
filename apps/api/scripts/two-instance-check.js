// CI only: two running APIs (A :4000, B :4001), one database, one Redis. Node 22+.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const [A, B] = ['http://localhost:4000', 'http://localhost:4001'];
const post = (base, path, body, token) => fetch(`${base}/api${path}`, { method: 'POST', body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) } });
const login = await post(A, '/auth/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
assert.equal(login.status, 200);
const { token } = await login.json();

const listen = (since) => new Promise((resolve, reject) => {
  const got = [];
  const ws = new WebSocket(`ws://localhost:4001/ws?matchId=demo&since=${since}`);
  ws.onerror = () => reject(new Error('ws failed'));
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); got.push(m); if (m.type === 'hello') resolve({ ws, got, head: m.lastSeq }); };
});
const until = async (ok, what) => { for (let i = 0; i < 100; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error(`timeout: ${what}`); };
const simulate = async () => assert.ok((await post(A, '/matches/demo/simulate', { count: 2 }, token)).ok);
const seqs = (c) => c.got.filter((m) => m.type === 'ball').map((m) => m.ball.seq);

const first = await listen(0);
await simulate();
await until(() => seqs(first).includes(first.head + 2), 'cross-instance balls');
// Chat has no database polling, so this only passes if Redis carried it to instance B.
assert.equal((await post(A, '/matches/demo/chat', { text: 'great shot 1' }, token)).status, 201);
await until(() => first.got.some((m) => m.type === 'chat'), 'cross-instance chat');
for (let i = 2; i <= 5; i++) assert.equal((await post(i % 2 ? A : B, '/matches/demo/chat', { text: `great shot ${i}` }, token)).status, 201);
assert.equal((await post(B, '/matches/demo/chat', { text: 'great shot 6' }, token)).status, 429);

const last = Math.max(...seqs(first));
first.ws.close();
execFileSync('docker', ['stop', process.env.REDIS_CONTAINER]);
await simulate(); // database writes must survive the outage
const second = await listen(last);
await until(() => seqs(second).length >= 2, 'replay during outage');
assert.deepEqual(seqs(second), [last + 1, last + 2]);
execFileSync('docker', ['start', process.env.REDIS_CONTAINER]);
let ready;
for (let i = 0; i < 100 && ready !== 'up'; i++) {
  await new Promise((r) => setTimeout(r, 200));
  ready = (await (await fetch(`${B}/api/health/ready`)).json()).redis;
}
assert.equal(ready, 'up');
second.ws.close();
console.log('PASS two instances, shared chat limit, outage, replay, recovery');
