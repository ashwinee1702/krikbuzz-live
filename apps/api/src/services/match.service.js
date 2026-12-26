import { randomInt } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { env } from '../config/env.js';
import { DEMO_TITLE, TEAMS, createInitialState } from '../engine/index.js';
import { prisma } from '../lib/prisma.js';
import { toMatchSummary } from './mappers.js';

export const DEMO_MATCH_ID = 'demo';

export async function listMatches() {
  const matches = await prisma.match.findMany({ orderBy: { createdAt: 'asc' },
    include: { balls: { orderBy: { seq: 'desc' }, take: 1, select: { result: true } } } });
  return matches.map(toMatchSummary);
}

/**
 * Idempotent. Creates the "demo" match with its initial simulator state and first innings.
 * Note: oversPerInnings is only applied when the row is first created.
 */
export async function ensureDemoMatch() {
  const existing = await prisma.match.findUnique({ where: { id: DEMO_MATCH_ID } });
  if (existing) return existing;

  const state = createInitialState({ round: 1, seed: randomInt(1, 2 ** 31 - 1), oversPerInnings: env.DEMO_OVERS });
  try {
    return await prisma.$transaction(async (tx) => {
      const match = await tx.match.create({
        data: {
          id: DEMO_MATCH_ID,
          name: DEMO_TITLE,
          status: 'LIVE',
          currentInnings: 1,
          oversPerInnings: env.DEMO_OVERS,
          engineState: state,
        },
      });
      await tx.innings.create({
        data: {
          matchId: DEMO_MATCH_ID,
          inningsNumber: 1,
          battingTeam: TEAMS[state.battingIdx].name,
          bowlingTeam: TEAMS[state.battingIdx === 0 ? 1 : 0].name,
        },
      });
      return match;
    });
  } catch (err) {
    // Another process created it first (e.g. seed and runner starting together).
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return prisma.match.findUniqueOrThrow({ where: { id: DEMO_MATCH_ID } });
    }
    throw err;
  }
}
