// WebSocket load test against a RUNNING server (Node 22+). node scripts/load-test.js
const { URL_WS = 'ws://localhost:4000/ws', MATCH = 'demo', CLIENTS = '50', SECONDS = '60' } = process.env;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const latencies = [];
const stats = { connectFailures: 0, unexpectedCloses: 0, duplicates: 0, gapsOrReorders: 0, missing: 0 };

function connect(c) {
  const since = c.last ?? 0;
  const openedAt = Date.now();
  const ws = (c.ws = new WebSocket(`${URL_WS}?matchId=${MATCH}&since=${since}`));
  let opened = false;
  ws.onopen = () => { opened = true; };
  ws.onclose = () => { if (c.ws === ws && !c.done) stats[opened ? 'unexpectedCloses' : 'connectFailures']++; };
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.type !== 'ball') return;
    const { seq, createdAt } = msg.ball;
    if (seq <= c.last) return void stats.duplicates++;
    if (seq !== c.last + 1) stats.gapsOrReorders++;
    c.last = seq;
    c.seen.add(seq);
    const made = Date.parse(createdAt);
    if (made >= openedAt) latencies.push(Date.now() - made); // live balls only, not replay
  };
}
const head = await new Promise((resolve, reject) => {
  setTimeout(() => reject(new Error('no hello within 10 s')), 10_000).unref();
  const ws = new WebSocket(`${URL_WS}?matchId=${MATCH}&since=0`);
  ws.onerror = () => reject(new Error(`cannot connect to ${URL_WS}`));
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.type === 'hello') { ws.close(); resolve(m.lastSeq); } };
});
const clients = Array.from({ length: Number(CLIENTS) }, () => ({ last: head, seen: new Set() }));
clients.forEach(connect);
const total = Number(SECONDS) * 1000;
await sleep(total / 3);
const dropped = clients.slice(0, Math.ceil(clients.length / 5));
for (const c of dropped) { const ws = c.ws; c.ws = null; ws.close(); }
await sleep(total / 3); // these clients miss balls
dropped.forEach(connect);
await sleep(total / 3);
// The database, via REST, decides what should have arrived (not what the clients saw).
const http = URL_WS.replace(/^ws/, 'http').replace(/\/ws$/, '');
let cutoff = head;
for (;;) {
  const res = await fetch(`${http}/api/matches/${MATCH}/balls?since=${cutoff}&limit=1000`);
  if (!res.ok) throw new Error(`balls request failed: ${res.status}`);
  const { balls } = await res.json();
  if (!balls.length) break;
  cutoff = balls.at(-1).seq;
  if (balls.length < 1000) break;
}
await sleep(3000); // drain
for (const c of clients) {
  c.done = true;
  for (let s = head + 1; s <= cutoff; s++) if (!c.seen.has(s)) stats.missing++;
  c.ws.close();
}
latencies.sort((a, b) => a - b);
const pct = (p) => latencies[Math.max(0, Math.ceil((p / 100) * latencies.length) - 1)] ?? null;
const report = { clients: clients.length, reconnected: dropped.length, balls: cutoff - head, liveSamples: latencies.length, p50: pct(50), p95: pct(95), p99: pct(99), ...stats };
console.log(JSON.stringify(report, null, 2));
const clean = Object.values(stats).every((n) => n === 0);
const pass = clean && cutoff > head && latencies.length > 0 && pct(99) <= 1000;
console.log(pass ? 'PASS' : 'FAIL (needs live balls, no failures and p99 <= 1000 ms)');
process.exit(pass ? 0 : 1);
