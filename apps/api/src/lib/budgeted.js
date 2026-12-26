/** Wraps an AI client so each generate() spends from one purpose's budget. Refusal rejects like an outage. */
export const budgeted = (ai, budget) => ({
  async generate(request) {
    if (!(await budget())) throw new Error('AI budget exhausted');
    return ai.generate(request);
  },
});
