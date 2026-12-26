import { Router } from 'express';
import { loginSchema, passwordChangeSchema, signupSchema } from '@krikbuzz/shared';
import { ipKey } from '../lib/clientIp.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../lib/errors.js';
import rateLimit from 'express-rate-limit';
import { redis } from '../lib/redis.js';
import { createSharedStore } from '../lib/redisLayer.js';
import { requireAuth } from '../middleware/auth.js';
import { revokeToken } from '../services/session.service.js';
import { validate } from '../middleware/validate.js';
import * as auth from '../services/auth.service.js';

export const authRouter = Router();

// Per IP, shared through Redis when configured. Login counts only FAILED attempts.
const shared = (name, options) => rateLimit({
  ...options, keyGenerator: (req) => ipKey(req.ip), standardHeaders: 'draft-7', legacyHeaders: false, store: createSharedStore(redis, name),
  message: { error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later' } },
});
const loginLimiter = shared('login', { windowMs: env.AUTH_RATE_LIMIT_WINDOW_MIN * 60_000, limit: env.AUTH_RATE_LIMIT_MAX, skipSuccessfulRequests: true });
const signupLimiter = shared('signup', { windowMs: 60 * 60_000, limit: 20 });

// Counts only failures, per account, so a stolen session cannot be used to guess the password.
const passwordLimiter = rateLimit({
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MIN * 60_000, limit: env.AUTH_RATE_LIMIT_MAX, skipSuccessfulRequests: true,
  keyGenerator: (req) => req.user.id, standardHeaders: 'draft-7', legacyHeaders: false, store: createSharedStore(redis, 'password'),
  message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts, please try again later' } },
});

// POST /api/auth/password  { currentPassword, newPassword }  ->  200 { user, token }
authRouter.post(
  '/password',
  requireAuth,
  passwordLimiter,
  validate({ body: passwordChangeSchema }),
  asyncHandler(async (req, res) => res.json(await auth.changePassword(req.user.id, req.body))),
);

// POST /api/auth/logout  ->  204; this token stops working on every instance
authRouter.post('/logout', requireAuth, asyncHandler(async (req, res) => {
  await revokeToken(req.headers.authorization.split(/\s+/)[1]);
  res.status(204).end();
}));

// POST /api/auth/signup  { email, password, name }  ->  201 { user, token }
authRouter.post(
  '/signup',
  signupLimiter,
  validate({ body: signupSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await auth.signup(req.body))),
);

// POST /api/auth/login  { email, password }  ->  200 { user, token }
authRouter.post(
  '/login',
  loginLimiter,
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => res.json(await auth.login(req.body))),
);
