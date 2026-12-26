import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { createProxyTrust } from './lib/clientIp.js';
import { logger } from './lib/logger.js';
import { makeLimiter } from './lib/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { statsRouter } from './routes/stats.js';
import { setRevocationCheck } from './middleware/auth.js';
import { isTokenRevoked } from './services/session.service.js';
import { apiRouter } from './routes/index.js';

export function createApp() {
  setRevocationCheck(isTokenRevoked);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', createProxyTrust(env.TRUSTED_PROXIES).isTrusted);

  app.use(pinoHttp({ logger, genReqId: (req, res) => {
    const given = req.headers['x-request-id'];
    const id = /^[\w-]{1,64}$/.test(given ?? '') ? given : randomUUID();
    res.setHeader('X-Request-Id', id);
    return id;
  }, autoLogging: { ignore: (req) => req.url?.startsWith('/api/health') } }));
  app.use(helmet());
  app.use(
    cors({
      // exact-match allowlist (WEB_ORIGIN, comma-separated); other origins get no CORS headers
      origin: (origin, cb) => cb(null, !origin || env.WEB_ORIGINS.includes(origin)),
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '16kb' }));
  app.use('/api', makeLimiter({ limit: 300 }));
  app.use('/api', apiRouter);
  app.use('/api', statsRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
