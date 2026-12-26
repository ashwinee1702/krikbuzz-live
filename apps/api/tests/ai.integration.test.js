import { test, expect } from 'vitest';
import { createCommentaryStore } from '../src/ai/features.js';

test.skipIf(!process.env.TEST_DATABASE_URL)('concurrent writers persist one retrievable row', async () => {
  const { prisma } = await import('../src/lib/prisma.js');
  const { appendNextDelivery } = await import('../src/services/ball.service.js');
  const { listCommentary } = await import('../src/services/ai.service.js');

  const storeCommentary = createCommentaryStore({
    db: prisma,
    ai: {
      generate: async () => {
        throw new Error('Gemini is disabled in this integration test');
      }
    },
    players: []
  });

  const id = `ai-${Date.now()}`;
  await prisma.match.create({ data: { id, name: 'AI test' } });

  try {
    const event = await appendNextDelivery(id);

    await Promise.all([
      storeCommentary(event),
      storeCommentary(event)
    ]);

    const ball = await prisma.ball.findUnique({
      where: { matchId_seq: { matchId: id, seq: event.seq } }
    });

    await expect(
      prisma.aiCommentary.create({
        data: { ballId: ball.id, commentary: 'dup' }
      })
    ).rejects.toMatchObject({ code: 'P2002' });

    expect(await listCommentary(id)).toEqual([
      {
        seq: event.seq,
        commentary: event.commentary,
        source: 'fallback'
      }
    ]);
  } finally {
    await prisma.match.delete({ where: { id } });
  }
});
