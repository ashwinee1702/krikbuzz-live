// No database, no network: fake sockets and a gated loader make the races deterministic.
import { describe, expect, it } from 'vitest';
import { createStreamClient } from '../../web/src/lib/streamClient.js';
import { createHub } from '../src/ws/hub.js';

const tick = () => new Promise((r) => setTimeout(r, 5));
const socket = () => {
  const s = { readyState: 1, bufferedAmount: 0, got: [], closed: null };
  s.send = (d) => s.got.push(JSON.parse(d).ball.seq);
  s.close = (code) => { s.closed = code; s.readyState = 3; };
  return s;
};
const store = (n) => {
  const db = { seqs: Array.from({ length: n }, (_, i) => i + 1), gate: null };
  db.add = () => db.seqs.push(db.seqs.length + 1);
  db.hub = (opts) => createHub({
    pageSize: 3,
    loadBalls: async (_, since, take) => {
      const rows = db.seqs.filter((s) => s > since).slice(0, take).map((seq) => ({ seq }));
      await db.gate;
      return rows;
    },
    loadHeads: async () => [['m', db.seqs.length]],
    ...opts,
  });
  return db;
};
const upTo = (n, from = 1) => Array.from({ length: n - from + 1 }, (_, i) => i + from);

describe('hub', () => {
  it('loses and repeats nothing when balls arrive during replay', async () => {
    const db = store(7);
    let release;
    db.gate = new Promise((r) => { release = r; });
    const hub = db.hub();
    const s = socket();
    hub.add({ socket: s, matchId: 'm', cursor: 2, head: 7 });
    db.add();
    await Promise.all([hub.notify(), hub.notify()]);
    db.add();
    await hub.notify();
    release();
    await tick();
    expect(s.got).toEqual(upTo(9, 3));
  });

  it('pauses on a full buffer, resumes without loss, and closes a client stuck too long', async () => {
    const db = store(5);
    const hub = db.hub({ maxBufferedBytes: 10, stallMs: 30 });
    const [ok, stuck] = [socket(), socket()];
    ok.bufferedAmount = stuck.bufferedAmount = 11;
    for (const s of [ok, stuck]) hub.add({ socket: s, matchId: 'm', cursor: 0, head: 5 });
    await tick();
    expect(ok.got).toEqual([]);
    ok.bufferedAmount = 0;
    await hub.notify();
    await new Promise((r) => setTimeout(r, 40));
    await hub.notify();
    await tick();
    expect(ok.got).toEqual(upTo(5));
    expect([stuck.closed, hub.clients.size]).toEqual([1013, 1]);
  });
});

describe('frontend stream client', () => {
  it('ignores duplicates, reconnects on a gap from the last processed seq, and closes old sockets', async () => {
    const sockets = [];
    class Fake {
      constructor(url) { this.url = url; sockets.push(this); }
      close() { this.closed = true; }
      ball(seq) { this.onmessage?.({ data: JSON.stringify({ type: 'ball', ball: { seq } }) }); }
    }
    const seen = [];
    const client = createStreamClient({ url: (n) => n, since: 0, baseDelayMs: 1, WebSocketImpl: Fake, onBall: (b) => seen.push(b.seq) });
    for (const seq of [1, 2, 2, 4]) sockets[0].ball(seq);
    await new Promise((r) => setTimeout(r, 15));
    expect([sockets.length, sockets[0].closed, sockets[1].url]).toEqual([2, true, 2]);
    sockets[0].ball(3); // late message from the old socket
    for (const seq of [3, 4]) sockets[1].ball(seq);
    client.stop();
    expect(seen).toEqual([1, 2, 3, 4]);
    expect(sockets[1].closed).toBe(true);
  });
});
