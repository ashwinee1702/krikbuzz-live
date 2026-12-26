export const BUCKETS = ['0-5', '6-10', '11+'];

export const cumulativeInnings = (ball) => (ball.round - 1) * 2 + ball.innings;

/** The over a fan can still predict, given the latest delivery; null when there is none. */
export function nextOver(latest, oversPerInnings = 20) {
  if (!latest) return null;
  const innings = cumulativeInnings(latest);
  if (latest.inningsEnded) return { innings: innings + 1, over: 0 };
  return latest.over + 1 < oversPerInnings ? { innings, over: latest.over + 1 } : null;
}

export function predictionState(p, latest) {
  if (p.status === 'VOID') return 'void (over not bowled)';
  if (p.status !== 'PENDING') return 'settled';
  if (!latest) return 'open';
  const now = cumulativeInnings(latest);
  return now > p.innings || (now === p.innings && latest.over >= p.over) ? 'locked' : 'open';
}

/** Changes whenever an over finishes, which is when the backend settles predictions. */
export const settleKey = (balls) =>
  balls.findLast((b) => b.inningsEnded || (b.isLegal && b.ball === 6))?.seq ?? 0;

export const mergeMessages = (a, b) =>
  [...new Map([...a, ...b].map((m) => [m.id, m])).values()].sort((x, y) => x.createdAt.localeCompare(y.createdAt)).slice(-100);
