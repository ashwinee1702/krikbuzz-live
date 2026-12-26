/**
 * Reconnecting ball stream. Applies balls strictly in seq order: duplicates are ignored and a
 * gap forces a reconnect from the last processed seq. At most one socket is live.
 */
export function createStreamClient({ url, since, backfill = 60, onBall, onChat, onStatus, onReset, WebSocketImpl = globalThis.WebSocket, idleMs = 45_000, baseDelayMs = 1000 }) {
  let last = since;
  let socket = null;
  let timer;
  let idle;
  let attempt = 0;
  let stopped = false;

  const drop = () => {
    clearTimeout(idle);
    if (!socket) return;
    socket.onmessage = socket.onclose = null;
    socket.close();
    socket = null;
  };
  const reconnect = () => {
    drop();
    if (stopped) return;
    onStatus?.('reconnecting');
    const delay = Math.min(baseDelayMs * 2 ** attempt++, 15_000);
    timer = setTimeout(connect, delay + Math.random() * delay * 0.5);
  };
  const watch = () => {
    clearTimeout(idle);
    idle = setTimeout(reconnect, idleMs); // half-open connections never fire onclose
  };
  function connect() {
    socket = new WebSocketImpl(url(last));
    socket.onclose = reconnect;
    socket.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return reconnect();
      }
      watch();
      if (msg.type === 'hello') {
        if (msg.lastSeq < last) { // server history was reset
          last = Math.max(0, msg.lastSeq - backfill);
          onReset?.();
          return reconnect();
        }
        onStatus?.('live');
      } else if (msg.type === 'chat') {
        onChat?.(msg.message);
      } else if (msg.type === 'ball') {
        const { seq } = msg.ball;
        if (seq <= last) return;
        if (seq !== last + 1) return reconnect();
        onBall(msg.ball); // if this throws, `last` is unchanged and the ball is fetched again
        last = seq;
        attempt = 0;
      } else if (msg.type === 'error' && msg.code === 'NOT_FOUND') {
        stopped = true;
        drop();
        onStatus?.('not_found');
      }
    };
    watch();
  }
  connect();
  return {
    lastSeq: () => last,
    stop() {
      stopped = true;
      clearTimeout(timer);
      drop();
    },
  };
}
