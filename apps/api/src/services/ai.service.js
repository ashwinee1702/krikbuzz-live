import { TEAMS } from '../engine/index.js';
import { commentaryBudget, summaryBudget } from '../lib/budget.js';
import { budgeted } from '../lib/budgeted.js';
import { gemini } from '../ai/gemini.js';
import { createCommentaryStore, inningsFacts, summaryNarrative } from '../ai/features.js';
import { notFound } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';

export const PLAYERS = TEAMS.flatMap((t) => t.players);
const summaries = new Map();

export function mapCommentaryRecord(r) {
  const tagged = /^\[(gemini|fallback)\] (.*)$/s.exec(r.commentary);
  return { seq: r.ball.seq, commentary: tagged?.[2] ?? r.commentary, source: tagged?.[1] ?? 'fallback' };
}

/** Fire-and-forget: never awaited by the delivery pipeline. */
export const storeCommentary = createCommentaryStore({ db: prisma, ai: budgeted(gemini, commentaryBudget), players: PLAYERS });

export async function listCommentary(matchId) {
  const rows = await prisma.aiCommentary.findMany({ where: { ball: { matchId } }, orderBy: { ball: { seq: 'desc' } }, take: 50,
    select: { commentary: true, ball: { select: { seq: true, commentary: true } } } });
  return rows.map(mapCommentaryRecord);
}

export async function inningsSummary(matchId, inningsNumber) {
  const innings = await prisma.innings.findUnique({ where: { matchId_inningsNumber: { matchId, inningsNumber } },
    include: { balls: { orderBy: { seq: 'asc' } } } });
  if (!innings?.balls.length) throw notFound('Innings');
  if (summaries.has(innings.id)) return summaries.get(innings.id);
  const facts = inningsFacts(innings.balls);
  let narrative = null;
  try {
    if (await summaryBudget()) narrative = await summaryNarrative(facts, gemini);
  } catch { /* facts alone are returned */ }
  const result = { final: innings.status === 'COMPLETED', narrative, ...facts };
  if (result.final && narrative) {
    summaries.set(innings.id, result);
    // The demo loops forever, so the cache must be bounded (oldest entry first).
    if (summaries.size > 100) summaries.delete(summaries.keys().next().value);
  }
  return result;
}
