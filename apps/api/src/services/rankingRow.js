/** Pure mapping of one aggregated ranking row; `name` must already be public-safe. */
export const rankingRow = (r, name) => ({ rank: r.rank, userId: r.userId, name, points: r.points, exact: r.exact,
  adjacent: r.adjacent, incorrect: r.settled - r.exact - r.adjacent, settled: r.settled,
  accuracy: r.settled ? r.exact / r.settled : null });
