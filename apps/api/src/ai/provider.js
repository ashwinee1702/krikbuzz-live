/** Answers a few factual questions from match data. NOT an LLM. */
export class RuleBasedProvider {
  name = 'rule-based';
  async answer(question, ctx) {
    const q = question.toLowerCase();
    const say = (answer) => ({ answer, provider: this.name });
    if (!ctx.scoreLine)
      return say('This match has not started yet.');
    if (/target|need|chase|require/.test(q)) {
      if (ctx.target === null || ctx.runs === null)
        return say('There is no target yet: the first innings is still in progress.');
      return say(`The target is ${ctx.target}; ${Math.max(0, ctx.target - ctx.runs)} more runs needed. ${ctx.scoreLine}.`);
    }
    if (/wicket|out\b/.test(q))
      return say(`${ctx.wickets} wicket(s) down. ${ctx.scoreLine}.`);
    if (/last|recent|previous|ball|happen/.test(q)) {
      return say(ctx.recentCommentary.length ? ctx.recentCommentary.slice(-3).join(' ') : 'No deliveries yet.');
    }
    if (/score|runs|how many|status|batting/.test(q))
      return say(`${ctx.scoreLine}.`);
    return say('I can currently answer questions about the score, wickets, target and recent deliveries. ' +
      'Open-ended answers need an LLM provider, which is not configured yet.');
  }
}

let provider = new RuleBasedProvider();

export const getAiProvider = () => provider;

/** Hook for future providers (e.g. a Gemini-backed implementation selected by env). */
export const setAiProvider = (p) => {
  provider = p;
};
