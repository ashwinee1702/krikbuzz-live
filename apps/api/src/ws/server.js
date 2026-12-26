import { WebSocket, WebSocketServer } from 'ws';
import { wsQuerySchema } from '@krikbuzz/shared';
import { env } from '../config/env.js';
import { createProxyTrust, ipKey } from '../lib/clientIp.js';
import { onBall, onChat } from '../lib/events.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { toBallEvent } from '../services/mappers.js';
import { createHub } from './hub.js';

const MESSAGE_LIMIT = 20; // inbound messages per 10 s; clients have nothing to say

/** WebSocket endpoint /ws?matchId=<id>&since=<seq>. Options override env (tests). */
export function attachWebSocket(server, options = {}) {
  const cfg = {
    pollMs: env.WS_POLL_MS,
    heartbeatMs: env.WS_HEARTBEAT_MS,
    maxConnections: env.WS_MAX_CONNECTIONS,
    maxPerIp: env.WS_MAX_CONNECTIONS_PER_IP,
    maxBufferedBytes: env.WS_MAX_BUFFERED_BYTES,
    stallMs: env.WS_STALL_MS,
    ...options,
  };
  const hub = createHub({
    ...cfg,
    onError: (err) => logger.error({ err }, 'ws stream failed'),
    loadBalls: async (matchId, since, take) => {
      const rows = await prisma.ball.findMany({ where: { matchId, seq: { gt: since } }, orderBy: { seq: 'asc' }, take });
      return rows.map(toBallEvent);
    },
    loadHeads: async (ids) => {
      const rows = await prisma.match.findMany({ where: { id: { in: ids } }, select: { id: true, lastSeq: true } });
      return rows.map((m) => [m.id, m.lastSeq]);
    },
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const perIp = new Map();
  const { clientIp } = createProxyTrust(env.TRUSTED_PROXIES);
  const ipOf = (req) => ipKey(clientIp(req.socket.remoteAddress, req.headers['x-forwarded-for']));

  const onUpgrade = (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const reject = (status) => {
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    };
    let url;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      return reject('400 Bad Request');
    }
    if (url.pathname !== '/ws') return reject('404 Not Found');
    const origin = req.headers.origin;
    if (env.NODE_ENV === 'production' && origin && !env.WEB_ORIGINS.includes(origin)) return reject('403 Forbidden');
    const parsed = wsQuerySchema.safeParse(Object.fromEntries(url.searchParams));
    if (!parsed.success) return reject('400 Bad Request');
    const ip = ipOf(req);
    if (wss.clients.size >= cfg.maxConnections) return reject('503 Service Unavailable');
    if ((perIp.get(ip) ?? 0) >= cfg.maxPerIp) return reject('429 Too Many Requests');
    wss.handleUpgrade(req, socket, head, (ws) => {
      perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
      ws.on('close', () => {
        perIp.set(ip, perIp.get(ip) - 1);
        if (!perIp.get(ip)) perIp.delete(ip);
      });
      handleConnection(ws, parsed.data).catch((err) => {
        logger.error({ err, matchId: parsed.data.matchId }, 'ws connection failed');
        ws.close(1011, 'internal error');
      });
    });
  };
  server.on('upgrade', onUpgrade);

  async function handleConnection(ws, q) {
    let client;
    let count = 0;
    let windowStart = Date.now();
    // Listeners go on before any await: an early protocol error or close must not be missed.
    ws.isAlive = true;
    ws.on('error', () => ws.terminate());
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('close', () => client && hub.remove(client));
    ws.on('message', () => {
      if (Date.now() - windowStart > 10_000) [windowStart, count] = [Date.now(), 0];
      if (++count > MESSAGE_LIMIT) ws.close(1008, 'too many messages');
    });
    const match = await prisma.match.findUnique({ where: { id: q.matchId }, select: { lastSeq: true } });
    if (ws.readyState !== WebSocket.OPEN) return;
    if (!match) {
      ws.send(JSON.stringify({ type: 'error', code: 'NOT_FOUND', message: 'Match not found' }));
      return ws.close(1008, 'match not found');
    }
    const resumeFrom = Math.min(q.since, match.lastSeq); // a cursor from the future is clamped
    ws.send(JSON.stringify({ type: 'hello', matchId: q.matchId, lastSeq: match.lastSeq, resumeFrom, serverTime: new Date().toISOString() }));
    client = hub.add({ socket: ws, matchId: q.matchId, cursor: resumeFrom, head: match.lastSeq });
  }

  const unsubBall = onBall(() => void hub.notify());
  const unsubChat = onChat((message) => hub.broadcastChat(message.matchId, message));
  const poll = setInterval(() => void hub.notify(), cfg.pollMs);
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) ws.terminate();
      else if (ws.readyState === WebSocket.OPEN) {
        ws.isAlive = false;
        ws.ping();
      }
    }
  }, cfg.heartbeatMs);

  return {
    hub,
    async close() {
      clearInterval(heartbeat);
      clearInterval(poll);
      unsubBall();
      unsubChat();
      server.off('upgrade', onUpgrade);
      for (const ws of wss.clients) ws.close(1001, 'server shutting down');
      const force = setTimeout(() => { for (const ws of wss.clients) ws.terminate(); }, 1000);
      await new Promise((resolve) => wss.close(() => resolve()));
      clearTimeout(force);
    },
  };
}
