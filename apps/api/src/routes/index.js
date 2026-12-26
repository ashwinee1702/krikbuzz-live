import { Router } from 'express';
import { authRouter } from './auth.js';
import { healthRouter } from './health.js';
import { matchesRouter } from './matches.js';

export const apiRouter = Router();

apiRouter.use(healthRouter); // GET /api/health

apiRouter.use('/auth', authRouter); // POST /api/auth/signup | /login

apiRouter.use('/matches', matchesRouter);
