import { Router } from 'express';
import { asyncHandler } from '../lib/errors.js';
import { redis } from '../lib/redis.js';
import { prisma } from '../lib/prisma.js';
import { simulator } from '../lib/status.js';

const DB_TIMEOUT_MS = 2000;
const ping = () => {
  let timer;
  const late = new Promise((_r, reject) => { timer = setTimeout(() => reject(new Error('timeout')), DB_TIMEOUT_MS); });
  return Promise.race([prisma.$queryRaw`SELECT 1`, late]).finally(() => clearTimeout(timer));
};

export const healthRouter = Router();

// Liveness: the process is up. Does not touch the database.
healthRouter.get('/health', (_req, res) => res.json({ status: 'ok' }));

// Readiness: the database answers.
healthRouter.get(
  '/health/ready',
  asyncHandler(async (_req, res) => {
    try {
      await ping();
      const state = redis.status(); // Redis is optional, so it never fails readiness
      res.set('Cache-Control', 'no-store').json({ status: 'ok', db: 'up', simulator: simulator.state, ...(state !== 'disabled' && { redis: state }) });
    } catch {
      res.status(503).json({ status: 'degraded', db: 'down' });
    }
  }),
);
