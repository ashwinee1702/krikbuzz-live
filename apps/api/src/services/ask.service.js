import { summarizeState } from '../engine/index.js';
import { notFound } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import { askBudget } from '../lib/budget.js';
import { gemini } from '../ai/gemini.js';
import { askGemini, inningsFacts } from '../ai/features.js';
import { toBallEvent } from './mappers.js';
import { getAiProvider } from '../ai/provider.js';

export async function askAboutMatch(matchId, question) {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match)
    throw notFound('Match');
  const recent = await prisma.ball.findMany({
    where: { matchId }, orderBy: { seq: 'desc' }, take: 6, select: { commentary: true },
  });
  const state = match.engineState;
  const s = summarizeState(state);
  if (gemini.enabled && s.battingTeam && (await askBudget())) {
    const rows = await prisma.ball.findMany({ where: { matchId, inningsNumber: match.currentInnings }, orderBy: { seq: 'asc' } });
    if (rows.length) {
      const { highlights, ...innings } = inningsFacts(rows);
      const facts = { ...innings, target: s.target, runRate: toBallEvent(rows.at(-1)).scoreAfter.runRate,
        recent: rows.slice(-6).map((r) => r.commentary) };
      try {
        return { answer: await askGemini(question, facts, gemini), provider: 'gemini' };
      } catch { /* rule-based fallback below */ }
    }
  }
  return getAiProvider().answer(question, {
    matchId,
    title: match.name,
    scoreLine: s.battingTeam ? `${s.battingTeam} ${s.runs}/${s.wickets} (${s.overs} overs)` : null,
    wickets: s.wickets,
    runs: s.runs,
    target: s.target,
    recentCommentary: recent.map((r) => r.commentary).reverse(),
  });
}
