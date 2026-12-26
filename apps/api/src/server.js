import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { startDemoRunner } from './demoRunner.js';
import { logger } from './lib/logger.js';
import { createShutdown } from './lib/shutdown.js';
import { redis } from './lib/redis.js';
import { prisma } from './lib/prisma.js';
import { attachWebSocket } from './ws/server.js';

await redis.start();
const server = http.createServer(createApp());
const ws = attachWebSocket(server);
const runner = env.DEMO_RUNNER_ENABLED ? startDemoRunner() : null;

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV, demoRunner: env.DEMO_RUNNER_ENABLED }, 'Krikbuzz API listening');
});

let serverClosed;
const shutdown = createShutdown({
  log: (m) => logger.info(m),
  steps: [
    ['stop accepting', () => { serverClosed = new Promise((r) => server.close(() => r())); server.closeIdleConnections(); }],
    ['simulator', () => runner?.stop()],
    ['websockets', () => ws.close()],
    ['http requests', () => serverClosed],
    ['redis', () => redis.close()],
    ['database', () => prisma.$disconnect()],
  ],
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void shutdown(signal));

process.on('unhandledRejection', (err) => logger.error({ err }, 'unhandledRejection'));
