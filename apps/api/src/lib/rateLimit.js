import rateLimit from 'express-rate-limit';
import { ipKey } from './clientIp.js';
import { redis } from './redis.js';
import { createSharedStore } from './redisLayer.js';

/** Rate limiter that answers with the API's standard JSON error body. */
export function makeLimiter({ windowMs = 60_000, limit, skipSuccessfulRequests = false, name }) {
  return rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests,
    keyGenerator: (req) => ipKey(req.ip),
    // A named limiter is shared between instances; unnamed ones stay per process.
    ...(name && { store: createSharedStore(redis, name) }),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later' } }),
  });
}
