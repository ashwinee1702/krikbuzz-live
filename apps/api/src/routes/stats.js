import { matchIdParamSchema } from '@krikbuzz/shared';
import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { asyncHandler, badRequest } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { globalLeaderboard, inningsBalls, listInnings, myPredictions, myStats } from '../services/stats.service.js';

const positive = (value, name) => {
  const n = Number(value ?? 1);
  if (!Number.isInteger(n) || n < 1 || n > 1_000_000) throw badRequest(`Invalid ${name}`);
  return n;
};
const idParams = validate({ params: matchIdParamSchema });
export const statsRouter = Router();
statsRouter.get('/leaderboard', asyncHandler(async (req, res) => res.json(await globalLeaderboard(positive(req.query.page, 'page')))));
statsRouter.get('/me/stats', requireAuth, asyncHandler(async (req, res) => res.json(await myStats(req.user.id))));
statsRouter.get('/me/predictions', requireAuth, asyncHandler(async (req, res) => res.json(await myPredictions(req.user.id, positive(req.query.page, 'page')))));
statsRouter.get('/matches/:id/innings', idParams, asyncHandler(async (req, res) => res.json({ innings: await listInnings(req.params.id) })));
statsRouter.get('/matches/:id/innings/:n', idParams, asyncHandler(async (req, res) => res.json({ balls: await inningsBalls(req.params.id, positive(req.params.n, 'innings')) })));
