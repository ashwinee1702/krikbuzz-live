/** Process-wide allowance, independent of client IP. */
export function createBudget(limit, windowMs = 60_000, now = Date.now) {
  let start = -Infinity;
  let used = 0;
  return () => {
    if (now() - start >= windowMs) { start = now(); used = 0; }
    return used++ < limit;
  };
}
