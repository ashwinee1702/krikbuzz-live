import { publicName } from '../ai/features.js';
import rateLimit from 'express-rate-limit';
import { prisma } from '../lib/prisma.js';
import { Router } from 'express';
import {
  askSchema,
  ballsQuerySchema,
  chatSchema,
  matchIdParamSchema,
  predictionSchema,
  simulateSchema,
} from '@krikbuzz/shared';
import { inningsSummary, listCommentary } from '../services/ai.service.js';
import { asyncHandler, badRequest } from '../lib/errors.js';
import { makeLimiter } from '../lib/rateLimit.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { askAboutMatch } from '../services/ask.service.js';
import { appendNextDelivery, getBallsSince } from '../services/ball.service.js';
import { postChatMessage } from '../services/chat.service.js';
import { listMatches } from '../services/match.service.js';
import { createPrediction, getLeaderboard } from '../services/prediction.service.js';

import { redis } from '../lib/redis.js';
import { createSharedStore } from '../lib/redisLayer.js';

export const matchesRouter = Router();
// 5 messages per 10 s per user, shared through Redis when configured
const chatLimiter = rateLimit({
  windowMs: 10_000, limit: 5, keyGenerator: (req) => req.user.id,
  store: createSharedStore(redis, 'chat'),
  message: { error: { code: 'RATE_LIMITED', message: 'You can send 5 messages every 10 seconds. Please wait.' } },
});
const idParams = validate({ params: matchIdParamSchema });

// GET /api/matches
matchesRouter.get('/', asyncHandler(async (_req, res) => res.json({ matches: await listMatches() })));

// GET /api/matches/:id/balls?since=<seq>&limit=<n>
matchesRouter.get(
  '/:id/balls',
  validate({ params: matchIdParamSchema, query: ballsQuerySchema }),
  asyncHandler(async (req, res) => {
    const { since, limit } = req.query;
    res.json(await getBallsSince(req.params.id, since, limit));
  }),
);

// POST /api/matches/:id/predictions  { innings, over, bucket }
matchesRouter.post(
  '/:id/predictions',
  requireAuth,
  makeLimiter({ limit: 60, name: 'predict' }),
  validate({ params: matchIdParamSchema, body: predictionSchema }),
  asyncHandler(async (req, res) => {
    const prediction = await createPrediction(req.user.id, req.params.id, req.body);
    res.status(201).json({ prediction });
  }),
);

// GET /api/matches/:id/leaderboard
matchesRouter.get(
  '/:id/leaderboard',
  idParams,
  asyncHandler(async (req, res) => res.json({ leaderboard: await getLeaderboard(req.params.id) })),
);

// POST /api/matches/:id/chat  { text }
matchesRouter.get('/:id/predictions', requireAuth, idParams, asyncHandler(async (req, res) => {
  const predictions = await prisma.prediction.findMany({
    where: { userId: req.user.id, matchId: req.params.id }, orderBy: [{ innings: 'desc' }, { over: 'desc' }], take: 20,
    select: { id: true, innings: true, over: true, bucket: true, status: true, points: true },
  });
  res.json({ predictions });
}));

matchesRouter.get('/:id/chat', idParams, asyncHandler(async (req, res) => {
  const rows = await prisma.chatMessage.findMany({
    where: { matchId: req.params.id }, orderBy: { createdAt: 'desc' }, take: 50, include: { user: { select: { name: true } } },
  });
  res.json({ messages: rows.reverse().map((m) => ({ id: m.id, name: publicName(m.user.name), text: m.text, createdAt: m.createdAt.toISOString() })) });
}));

matchesRouter.post(
  '/:id/chat',
  requireAuth,
  chatLimiter,
  validate({ params: matchIdParamSchema, body: chatSchema }),
  asyncHandler(async (req, res) => {
    const message = await postChatMessage(req.user.id, req.params.id, req.body.text);
    res.status(201).json({ message });
  }),
);

matchesRouter.get('/:id/commentary', idParams, asyncHandler(async (req, res) => res.json({ commentary: await listCommentary(req.params.id) })));

// GET /api/matches/:id/innings/:n/summary
matchesRouter.get('/:id/innings/:n/summary', makeLimiter({ limit: 20, name: 'summary' }), idParams, asyncHandler(async (req, res) => {
  const n = Number(req.params.n);
  if (!Number.isInteger(n) || n < 1 || n > 1_000_000) throw badRequest('Invalid innings number');
  res.json(await inningsSummary(req.params.id, n));
}));

// POST /api/matches/:id/ask  { question }
matchesRouter.post(
  '/:id/ask',
  makeLimiter({ limit: 20, name: 'ask' }),
  validate({ params: matchIdParamSchema, body: askSchema }),
  asyncHandler(async (req, res) => res.json(await askAboutMatch(req.params.id, req.body.question))),
);

// POST /api/matches/:id/simulate  { count? }   ADMIN ONLY (role re-checked against the database)
matchesRouter.post(
  '/:id/simulate',
  requireAdmin,
  makeLimiter({ limit: 10, name: 'simulate' }),
  validate({ params: matchIdParamSchema, body: simulateSchema }),
  asyncHandler(async (req, res) => {
    const balls = [];
    for (let i = 0; i < req.body.count; i++) balls.push(await appendNextDelivery(req.params.id));
    res.status(201).json({ balls, lastSeq: balls[balls.length - 1].seq });
  }),
);
