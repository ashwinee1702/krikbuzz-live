import { gemini } from '../ai/gemini.js';
import { env } from '../config/env.js';
import { chatDecision, publicName } from '../ai/features.js';
import { AppError, notFound } from '../lib/errors.js';
import { moderationBudget } from '../lib/budget.js';
import { budgeted } from '../lib/budgeted.js';
import { publishChat } from '../lib/events.js';
import { prisma } from '../lib/prisma.js';

export async function postChatMessage(userId, matchId, text) {
  const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
  if (!match) throw notFound('Match');
  const verdict = await chatDecision(text, budgeted(gemini, moderationBudget), { failClosed: env.CHAT_FAIL_CLOSED });
  if (verdict.status === 422) throw new AppError(422, 'MESSAGE_REJECTED', 'Message rejected by moderation.');
  if (verdict.status === 503) throw new AppError(503, 'MODERATION_UNAVAILABLE', 'Moderation is unavailable, so your message was not posted. Try again later.');
  if (verdict.checked === 'local') console.warn('chat moderation: posted on local check only');
  const row = await prisma.chatMessage.create({
    data: { userId, matchId, text },
    include: { user: { select: { name: true } } },
  });
  const dto = {
    id: row.id,
    matchId,
    userId,
    name: publicName(row.user.name),
    text: row.text,
    createdAt: row.createdAt.toISOString(),
  };
  publishChat(dto);
  return { ...dto, moderation: verdict.checked };
}
