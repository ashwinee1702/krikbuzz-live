import { logger } from './logger.js';
import { createBudget } from './localBudget.js';
import { redis } from './redis.js';
import { createSharedBudget } from './redisLayer.js';

const fallback = process.env.REDIS_AI_FALLBACK || (process.env.NODE_ENV === 'production' ? 'deny' : 'local');

/** One independent per-minute allowance per purpose, so no feature can starve another. */
const budget = (name, variable, standard) => {
  const limit = Number(process.env[variable] ?? standard) || 0;
  return createSharedBudget({ redis, name, local: createBudget(limit), limit, fallback, log: (m) => logger.warn(`${name}: ${m}`) });
};
export const askBudget = budget('ai-public', 'PUBLIC_AI_PER_MINUTE', 30);
export const summaryBudget = budget('ai-summary', 'SUMMARY_AI_PER_MINUTE', 10);
export const moderationBudget = budget('ai-moderation', 'MODERATION_AI_PER_MINUTE', 60);
export const commentaryBudget = budget('ai-commentary', 'COMMENTARY_AI_PER_MINUTE', 20);
