import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-goog-api-key"]', 'res.headers["set-cookie"]',
    'password', 'token', 'apiKey', '*.password', '*.passwordHash', '*.token', '*.apiKey'],
  transport: env.NODE_ENV === 'development' ? { target: 'pino-pretty', options: { colorize: true } } : undefined,
});
