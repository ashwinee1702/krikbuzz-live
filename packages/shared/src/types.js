// Shared domain constants, helpers and JSDoc type definitions.
// Types here are documentation for editors; runtime validation lives in schemas.js (Zod).

/**
 * @typedef {'wide' | 'no_ball' | 'bye' | 'leg_bye'} ExtraType
 * @typedef {'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped'} WicketKind
 * @typedef {'SCHEDULED' | 'LIVE' | 'COMPLETED'} MatchStatus
 * @typedef {'FAN' | 'ADMIN'} Role
 * @typedef {'0-5' | '6-10' | '11+'} PredictionBucket
 * @typedef {'PENDING' | 'WON' | 'LOST'} PredictionStatus
 *
 * @typedef {Object} ScoreSnapshot
 * @property {number} runs
 * @property {number} wickets
 * @property {number} legalBalls
 *
 * One delivery. `seq` is unique and strictly increasing within a match (across rounds).
 * `over` is 0-based; `ball` is the number of legal balls bowled in that over AFTER this
 * delivery (0-6), so it displays in standard notation as `${over}.${ball}`.
 * @typedef {Object} BallEvent
 * @property {string} matchId
 * @property {number} seq
 * @property {number} round
 * @property {1 | 2} innings
 * @property {number} over
 * @property {number} ball
 * @property {boolean} isLegal
 * @property {string} battingTeam
 * @property {string} batter
 * @property {string} nonStriker
 * @property {string} bowler
 * @property {number} runsOffBat
 * @property {ExtraType | null} extraType
 * @property {number} extraRuns
 * @property {number} totalRuns
 * @property {boolean} isBoundary
 * @property {{ kind: WicketKind, playerOut: string } | null} wicket
 * @property {string} commentary
 * @property {ScoreSnapshot} scoreAfter
 * @property {number | null} target  Target in force during this delivery (2nd innings only)
 * @property {boolean} inningsEnded
 * @property {string | null} result  Set on the final delivery of a round
 * @property {string} createdAt      ISO timestamp
 *
 * @typedef {Object} MatchSummary
 * @property {string} id
 * @property {string} name
 * @property {MatchStatus} status
 * @property {number} currentInnings
 * @property {number} round
 * @property {number} lastSeq
 * @property {1 | 2 | null} innings
 * @property {string | null} battingTeam
 * @property {number | null} runs
 * @property {number | null} wickets
 * @property {string | null} overs
 * @property {number | null} target
 *
 * @typedef {Object} LeaderboardEntry
 * @property {number} rank
 * @property {string} userId
 * @property {string} name
 * @property {number} points
 * @property {number} correct
 * @property {number} total
 *
 * @typedef {Object} ChatMessageDto
 * @property {string} id
 * @property {string} matchId
 * @property {string} userId
 * @property {string} name
 * @property {string} text
 * @property {string} createdAt
 *
 * @typedef {Object} AuthUserDto
 * @property {string} id
 * @property {string} email
 * @property {string} name
 * @property {Role} role
 *
 * Messages sent by the WebSocket server (discriminated by `type`):
 *   { type: 'hello', matchId, lastSeq, serverTime }
 *   { type: 'ball', ball: BallEvent }
 *   { type: 'chat', message: ChatMessageDto }
 *   { type: 'error', code, message }
 * @typedef {Object} WsServerMessage
 * @property {'hello' | 'ball' | 'chat' | 'error'} type
 *
 * Error body returned by every failing REST call.
 * @typedef {{ error: { code: string, message: string, details?: unknown } }} ApiErrorBody
 */

/** Over-runs buckets, in ascending order (neighbours in this list are "adjacent"). */
export const PREDICTION_BUCKETS = Object.freeze(['0-5', '6-10', '11+']);

export const CORRECT_POINTS = 10;
export const ADJACENT_POINTS = 3;

/**
 * @param {number} runs total runs conceded in the over (extras included)
 * @returns {PredictionBucket}
 */
export function bucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/**
 * Correct bucket: 10. Adjacent bucket: 3. Otherwise: 0.
 * @param {PredictionBucket} predicted
 * @param {PredictionBucket} actual
 * @returns {number}
 */
export function scorePrediction(predicted, actual) {
  const p = PREDICTION_BUCKETS.indexOf(predicted);
  const a = PREDICTION_BUCKETS.indexOf(actual);
  if (p === -1 || a === -1) throw new RangeError(`Unknown prediction bucket: ${predicted} / ${actual}`);
  const distance = Math.abs(p - a);
  if (distance === 0) return CORRECT_POINTS;
  return distance === 1 ? ADJACENT_POINTS : 0;
}

/**
 * Innings numbers are cumulative within a match: round 1 = innings 1-2, round 2 = 3-4, ...
 * @param {number} round 1-based round (a looping demo match plays many rounds)
 * @param {1 | 2} innings innings within the round
 */
export const inningsNumberOf = (round, innings) => (round - 1) * 2 + innings;

/** Inverse of inningsNumberOf. @param {number} n */
export const splitInningsNumber = (n) => ({ round: Math.ceil(n / 2), innings: /** @type {1 | 2} */ (((n - 1) % 2) + 1) });

/**
 * Standard cricket notation: 14 legal balls -> "2.2".
 * @param {number} legalBalls
 * @returns {string}
 */
export function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

/** Runs per six legal balls (2 d.p.); 14 balls is 2.333 overs, not 2.2. */
export const runRate = (runs, legalBalls) => (legalBalls ? Math.round((runs * 600) / legalBalls) / 100 : 0);
