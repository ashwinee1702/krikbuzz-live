import { logger } from './logger.js';
import { createRedisLayer } from './redisLayer.js';

export const redis = createRedisLayer({
  url: process.env.REDIS_URL || '',
  prefix: process.env.REDIS_PREFIX || 'krikbuzz',
  timeoutMs: Number(process.env.REDIS_TIMEOUT_MS) || 500,
  loadClient: async () => (await import('redis')).createClient,
  log: (message) => logger.warn(message),
});
