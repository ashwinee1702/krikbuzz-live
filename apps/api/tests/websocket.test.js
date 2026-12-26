// Real sockets and real PostgreSQL; the last block also starts two real API processes.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; !(await fn());) {
    if (Date.now() > end) throw new Error('timed out');
    await wait(10);
  }
};
const dot = { outcome: { kind: 'legal', runsOffBat: 0 } };

function connect(port, matchId, since = 0, opts) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=${matchId}&since=${since}`, opts);
  const c = { ws, seqs: [], latencies: [], hello: null, code: null, failed: false, opened: Date.now() };
  ws.on('message', (data) => {
    const msg = JSON.parse(data);
    if (msg.type === 'hello') c.hello = msg;
    if (msg.type !== 'ball') return;
    c.seqs.push(msg.ball.seq);
    const at = Date.parse(msg.ball.createdAt);
    if (at >= c.opened) c.latencies.push(Date.now() - at);
  });
  ws.on('error', () => { c.failed = true; });
  ws.on('close', (code) => { c.code = code; });
  return c;
}
/** Missing and duplicate seqs after `since`, plus ordering. */
const audit = (seqs, since = 0) => ({
  missing: seqs.length ? seqs.at(-1) - since - new Set(seqs).size : 0,
  duplicates: seqs.length - new Set(seqs).size,
  ordered: seqs.every((s, i) => s === since + i + 1),
});
const clean = { missing: 0, duplicates: 0, ordered: true };

describe.skipIf(!process.env.TEST_DATABASE_URL)('websocket streaming (real PostgreSQL)', () => {
  const id = `ws-${randomBytes(4).toString('hex')}`;
  let prisma, append, server, wsServer, port;
  const add = async (n) => { for (let i = 0; i < n; i++) await append(id, dot); };

  beforeAll(async () => {
    ({ prisma } = await import('../src/lib/prisma.js'));
    ({ appendNextDelivery: append } = await import('../src/services/ball.service.js'));
    const { attachWebSocket } = await import('../src/ws/server.js');
    await prisma.match.create({ data: { id, name: id, status: 'LIVE', oversPerInnings: 20 } });
    await add(30);
    server = http.createServer();
    wsServer = attachWebSocket(server, { heartbeatMs: 100, maxPerIp: 60 });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    port = server.address().port;
  });
  afterAll(async () => {
    await wsServer.close();
    server.close();
    await prisma.match.deleteMany({ where: { id } });
    await prisma.$disconnect();
  });

  it('replays, goes live, and resumes after a disconnect', async () => {
    const a = connect(port, id);
    await until(() => a.seqs.length === 30);
    await add(2);
    await until(() => a.seqs.length === 32);
    a.ws.close();
    await add(5);
    const b = connect(port, id, 32);
    await until(() => b.seqs.length === 5);
    expect([audit(a.seqs), audit(b.seqs, 32)]).toEqual([clean, clean]);
    b.ws.close();
  });

  it('survives a reconnect during replay and a cursor from the future', async () => {
    const a = connect(port, id);
    a.ws.once('message', () => a.ws.terminate());
    const b = connect(port, id);
    const ahead = connect(port, id, 999999);
    await until(() => ahead.hello);
    const head = ahead.hello.lastSeq;
    expect(ahead.hello.resumeFrom).toBe(head);
    await add(3);
    await until(() => b.seqs.length === head + 3 && ahead.seqs.length === 3);
    expect([audit(b.seqs), audit(ahead.seqs, head)]).toEqual([clean, clean]);
    b.ws.close();
    ahead.ws.close();
  });

  it('serves 50 clients during concurrent writes', async () => {
    const started = Date.now();
    const clients = Array.from({ length: 50 }, () => connect(port, id));
    await add(20);
    const head = (await prisma.match.findUnique({ where: { id } })).lastSeq;
    await until(() => clients.every((c) => c.seqs.length === head));
    const latencies = clients.flatMap((c) => c.latencies);
    const totals = clients.map((c) => audit(c.seqs));
    const metrics = {
      clients: 50,
      replayAndCatchUpMs: Date.now() - started,
      maxLiveLatencyMs: Math.max(...latencies),
      missing: totals.reduce((n, t) => n + t.missing, 0),
      duplicates: totals.reduce((n, t) => n + t.duplicates, 0),
      failures: clients.filter((c) => c.failed).length,
    };
    console.log('METRICS single-process', JSON.stringify(metrics));
    expect(totals.every((t) => t.ordered)).toBe(true);
    expect(metrics).toMatchObject({ missing: 0, duplicates: 0, failures: 0 });
    expect(metrics.maxLiveLatencyMs).toBeLessThan(1000);
    clients.forEach((c) => c.ws.close());
    await until(() => wsServer.hub.clients.size === 0);
  });

  it('terminates a client that stops answering pings', async () => {
    const dead = connect(port, id, 0, { autoPong: false });
    await until(() => dead.code === 1006);
    await until(() => wsServer.hub.clients.size === 0);
  });

  it('rejects bad input and limits without crashing', async () => {
    for (const since of ['-1', 'abc', '1e300']) {
      const c = connect(port, id, since);
      await until(() => c.failed);
    }
    const big = connect(port, id);
    big.ws.on('open', () => big.ws.send('x'.repeat(5000)));
    await until(() => big.code === 1009);
    const chatty = connect(port, id);
    chatty.ws.on('open', () => { for (let i = 0; i < 25; i++) chatty.ws.send('{bad'); });
    await until(() => chatty.code === 1008);
    const many = Array.from({ length: 62 }, () => connect(port, id));
    await until(() => many.filter((c) => c.failed).length === 2);
    many.forEach((c) => c.ws.close());
  });

  describe('two API processes', () => {
    const procs = [];
    const ports = [4711, 4712];
    beforeAll(async () => {
      for (const p of ports) {
        procs.push(spawn(process.execPath, ['src/server.js'], {
          cwd: fileURLToPath(new URL('..', import.meta.url)),
          env: { ...process.env, PORT: String(p), DEMO_RUNNER_ENABLED: 'true', DEMO_TICK_MS: '500' },
          stdio: 'ignore',
        }));
      }
      await until(async () => (await Promise.all(ports.map((p) => fetch(`http://127.0.0.1:${p}/api/health`).then((r) => r.ok, () => false)))).every(Boolean), 15_000);
      await until(() => prisma.match.findUnique({ where: { id: 'demo' } }));
    });
    afterAll(() => procs.forEach((p) => p.kill('SIGKILL')));

    it('delivers leader balls to clients of both instances, including after the leader dies', async () => {
      const since = (await prisma.match.findUnique({ where: { id: 'demo' } })).lastSeq;
      const clients = Array.from({ length: 50 }, (_, i) => connect(ports[i % 2], 'demo', since));
      await until(() => clients.every((c) => c.seqs.length >= 6), 15_000);
      const latencies = clients.flatMap((c) => c.latencies);
      const totals = clients.map((c) => audit(c.seqs, since));
      const max = Math.max(...latencies);
      console.log('METRICS two-process', JSON.stringify({ clients: 50, samples: latencies.length, maxLiveLatencyMs: max, missing: totals.reduce((n, t) => n + t.missing, 0), duplicates: totals.reduce((n, t) => n + t.duplicates, 0), failures: clients.filter((c) => c.failed).length }));
      expect(totals).toEqual(clients.map(() => clean));
      expect(max).toBeLessThan(1000);

      // Kill one process (whichever it is); clients of the other one must keep receiving.
      for (const victim of [0, 1]) {
        procs[victim].kill('SIGKILL');
        const other = victim === 0 ? clients[1] : connect(ports[0], 'demo', since); // [0] died with its process
        await until(() => other.hello);
        const at = other.hello.lastSeq - since;
        await until(() => other.seqs.length >= at + 3);
        expect(audit(other.seqs, since)).toEqual(clean);
        if (victim === 0) {
          procs[0] = spawn(process.execPath, ['src/server.js'], { cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, PORT: '4711', DEMO_RUNNER_ENABLED: 'true', DEMO_TICK_MS: '500' }, stdio: 'ignore' });
          await until(() => fetch('http://127.0.0.1:4711/api/health').then((r) => r.ok, () => false), 15_000);
        }
      }
      clients.forEach((c) => c.ws.terminate());
    }, 40_000);
  });
});
