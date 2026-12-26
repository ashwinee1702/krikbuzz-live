import { z } from 'zod';
import { createProxyTrust } from '../lib/clientIp.js';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

    // Authentication
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters (openssl rand -hex 32)'),
    JWT_EXPIRES_IN: z
      .string()
      .regex(/^\d+[smhd]$/, 'Use a number plus s, m, h or d, e.g. 1h or 7d')
      .default('1d'),
    BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10), // failed logins per window per IP
    AUTH_RATE_LIMIT_WINDOW_MIN: z.coerce.number().int().min(1).default(15),

    // HTTP
    WEB_ORIGIN: z.string().default('http://localhost:3000'), // comma-separated allowlist
    TRUSTED_PROXIES: z.string().default(''), // proxy IPs/CIDRs; empty ignores X-Forwarded-For
    TRUST_PROXY: z.coerce.number().int().min(0).default(0), // removed: hop counts can be spoofed

    // WebSocket streaming
    WS_POLL_MS: z.coerce.number().int().min(50).max(1000).default(250),
    WS_HEARTBEAT_MS: z.coerce.number().int().min(1000).default(30_000),
    WS_MAX_CONNECTIONS: z.coerce.number().int().min(1).default(500),
    WS_MAX_CONNECTIONS_PER_IP: z.coerce.number().int().min(1).default(100),
    WS_MAX_BUFFERED_BYTES: z.coerce.number().int().min(1024).default(1_000_000),
    WS_STALL_MS: z.coerce.number().int().min(100).default(10_000),

    // Chat moderation: reject (503) what cannot be judged, unless explicitly set to false
    CHAT_FAIL_CLOSED: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),

    // Demo match
    DEMO_RUNNER_ENABLED: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
    // Requirement: the demo emits at least one delivery every 3 seconds.
    DEMO_TICK_MS: z.coerce.number().int().min(250).max(3000).default(2500),
    DEMO_OVERS: z.coerce.number().int().min(1).max(20).default(20),
  })
  .superRefine((e, ctx) => {
    if (e.TRUST_PROXY > 0) ctx.addIssue({ code: 'custom', path: ['TRUST_PROXY'], message: 'Replaced by TRUSTED_PROXIES (list proxy IPs/CIDRs)' });
    try { createProxyTrust(e.TRUSTED_PROXIES); } catch (err) { ctx.addIssue({ code: 'custom', path: ['TRUSTED_PROXIES'], message: err.message }); }
    if (e.NODE_ENV !== 'test' && /^change-me/i.test(e.JWT_SECRET)) {
      ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'Placeholder JWT_SECRET is not allowed' });
    }
    if (e.NODE_ENV === 'production' && e.BCRYPT_COST < 10) {
      ctx.addIssue({ code: 'custom', path: ['BCRYPT_COST'], message: 'BCRYPT_COST must be >= 10 in production' });
    }
    if (e.NODE_ENV === 'production') {
      for (const key of ['DATABASE_URL', 'WEB_ORIGIN']) {
        if (!process.env[key]) ctx.addIssue({ code: 'custom', path: [key], message: `${key} must be set in production` });
      }
    }
    for (const origin of e.WEB_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)) {
      if (!z.string().url().safeParse(origin).success) {
        ctx.addIssue({ code: 'custom', path: ['WEB_ORIGIN'], message: `Invalid origin: ${origin}` });
      }
    }
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  console.error(JSON.stringify(parsed.error.flatten().fieldErrors, null, 2));
  process.exit(1);
}

export const env = {
  ...parsed.data,
  WEB_ORIGINS: parsed.data.WEB_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean),
};
