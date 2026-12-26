import { WebSocket } from 'ws';

/**
 * Per-client cursor streaming. PostgreSQL is the only source of balls and the only buffer:
 * each client is sent "rows with seq > cursor", page by page, by at most one pump at a time.
 * There is no replay-to-live hand-over, so there is no gap or duplicate window.
 * seq is allocated under a row lock, so commit order equals seq order.
 */
export function createHub({ loadBalls, loadHeads, onError, pageSize = 200, maxBufferedBytes = 1_000_000, stallMs = 10_000 }) {
  const clients = new Set();
  const heads = new Map(); // matchId -> highest committed seq seen
  const inflight = new Map(); // shares one query between clients at the same position
  let checking = false;
  let recheck = false;

  const page = (matchId, cursor) => {
    const key = `${matchId}:${cursor}:${heads.get(matchId)}`;
    if (!inflight.has(key)) {
      const query = loadBalls(matchId, cursor, pageSize)
        .then((balls) => balls.map((ball) => ({ seq: ball.seq, data: JSON.stringify({ type: 'ball', ball }) })))
        .finally(() => inflight.delete(key));
      inflight.set(key, query);
    }
    return inflight.get(key);
  };

  const open = (c) => clients.has(c) && c.socket.readyState === WebSocket.OPEN;
  const full = (c) => c.socket.bufferedAmount > maxBufferedBytes;

  /** A full send buffer pauses the client (cursor stays put); too long and it must reconnect. */
  function stalled(c) {
    if (!full(c)) return false;
    c.stalledAt ??= Date.now();
    if (Date.now() - c.stalledAt >= stallMs) {
      clients.delete(c);
      c.socket.close(1013, 'slow consumer: reconnect with since');
    }
    return true;
  }

  async function pump(c) {
    if (c.busy) return void (c.again = true);
    c.busy = true;
    try {
      do {
        c.again = false;
        while (open(c) && !stalled(c)) {
          const rows = await page(c.matchId, c.cursor);
          let sent = 0;
          for (const row of rows) {
            if (!open(c) || full(c)) break;
            sent += 1;
            if (row.seq <= c.cursor) continue;
            c.socket.send(row.data);
            c.cursor = row.seq;
            c.stalledAt = null;
          }
          if (sent === rows.length && rows.length < pageSize) break;
        }
      } while (c.again && open(c));
    } catch (err) {
      onError?.(err);
      clients.delete(c);
      c.socket.close(1011, 'internal error');
    } finally {
      c.busy = false;
    }
  }

  /** Cheap "anything new?" check: one query for all subscribed matches. */
  async function notify() {
    if (checking) return void (recheck = true);
    checking = true;
    try {
      do {
        recheck = false;
        const ids = [...new Set([...clients].map((c) => c.matchId))];
        if (!ids.length) break;
        for (const [id, seq] of await loadHeads(ids)) heads.set(id, seq);
        for (const c of clients) if ((heads.get(c.matchId) ?? 0) > c.cursor) void pump(c);
      } while (recheck);
    } catch (err) {
      onError?.(err);
    } finally {
      checking = false;
    }
  }

  return {
    clients,
    notify,
    add({ socket, matchId, cursor, head }) {
      const c = { socket, matchId, cursor, busy: false, again: false, stalledAt: null };
      heads.set(matchId, Math.max(head, heads.get(matchId) ?? 0));
      clients.add(c);
      void pump(c);
      return c;
    },
    remove: (c) => clients.delete(c),
    broadcastChat(matchId, message) {
      const data = JSON.stringify({ type: 'chat', message });
      for (const c of clients) {
        if (c.matchId !== matchId || !open(c)) continue;
        if (full(c)) c.socket.close(1013, 'slow consumer: reconnect with since');
        else c.socket.send(data);
      }
    },
  };
}
