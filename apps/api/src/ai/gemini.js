export function createGemini({ apiKey = process.env.GEMINI_API_KEY, model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  timeoutMs = Number(process.env.GEMINI_TIMEOUT_MS) || 10_000,
  retries = Math.min(Number(process.env.GEMINI_MAX_RETRIES ?? 2) || 0, 3), totalTimeoutMs = Number(process.env.GEMINI_TOTAL_TIMEOUT_MS) || 25_000, backoffMs = 500, fetchImpl = fetch, log = console.warn,
  random = Math.random, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const cache = new Map(); // key -> promise: dedupes in-flight calls and caches successes
  const stats = { calls: 0, failures: 0, totalMs: 0 };
  let blockedUntil = 0;

  async function call(body) {
    const deadline = Date.now() + totalTimeoutMs;
    for (let attempt = 0; ; attempt++) {
      const started = Date.now();
      stats.calls++;
      let status = 0;
      try {
        const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
          body, signal: AbortSignal.timeout(Math.max(1, Math.min(timeoutMs, deadline - Date.now()))),
        });
        status = res.status;
        if (!res.ok) throw new Error(`HTTP ${status}`);
        const candidate = (await res.json()).candidates?.[0];
        if (candidate?.finishReason && candidate.finishReason !== 'STOP') throw new Error('incomplete response');
        const text = candidate?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
        if (!text) throw new Error('empty response');
        return text;
      } catch (err) {
        stats.failures++;
        log(`gemini failure status=${status} type=${err.name} attempt=${attempt + 1} ms=${Date.now() - started}`); // never log key, prompt or body
        if (status === 429) blockedUntil = Date.now() + 60_000;
        const retryable = err.name === 'TimeoutError' || [0, 408, 500, 502, 503, 504].includes(status);
        const delay = backoffMs * 2 ** attempt * (0.5 + random() / 2); // jitter
        if (!retryable || attempt >= retries || Date.now() + delay >= deadline || Date.now() < blockedUntil) throw new Error('Gemini unavailable');
        await sleep(delay);
      } finally {
        stats.totalMs += Date.now() - started;
      }
    }
  }

  return {
    stats,
    enabled: Boolean(apiKey),
    generate({ system, input, json = false, maxOutputTokens = 512, keep = true }) {
      if (!apiKey || Date.now() < blockedUntil) return Promise.reject(new Error('Gemini unavailable'));
      const body = JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(input).slice(0, 12_000) }] }],
        generationConfig: { maxOutputTokens, ...(json && { responseMimeType: 'application/json' }) },
      });
      if (!cache.has(body)) {
        const p = call(body);
        cache.set(body, p);
        p.then(() => keep || cache.delete(body), () => cache.delete(body));
        if (cache.size > 200) cache.delete(cache.keys().next().value);
      }
      return cache.get(body);
    },
  };
}
export const gemini = createGemini();
