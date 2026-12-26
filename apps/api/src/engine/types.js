// Engine type definitions (JSDoc only; there is no runtime code in this module).

/**
 * Full simulator state. Plain JSON only: it is persisted in matches.engineState.
 * @typedef {Object} EngineState
 * @property {number} round
 * @property {1 | 2} innings
 * @property {'in_progress' | 'complete'} status
 * @property {0 | 1} battingIdx   Index into TEAMS of the side currently batting
 * @property {number} runs
 * @property {number} wickets
 * @property {number} legalBalls
 * @property {number} striker     Index into the batting squad's players
 * @property {number} nonStriker
 * @property {number} nextBatter
 * @property {number} bowlerIdx   Index into the bowling squad's bowlers (0-4)
 * @property {number | null} target
 * @property {number} oversPerInnings
 * @property {number} rng         Persisted PRNG state, so a restart continues deterministically
 */

/**
 * What happened on a delivery, before it is applied to the state. One of:
 *   { kind: 'legal', runsOffBat, wicket?: { kind: WicketKind, out: 'striker' | 'nonStriker' } }
 *   { kind: 'legal_extra', extraType: 'bye' | 'leg_bye', runs }
 *   { kind: 'wide', additionalRuns, stumped? }
 *   { kind: 'no_ball', runsOffBat }
 * @typedef {Object} Outcome
 * @property {'legal' | 'legal_extra' | 'wide' | 'no_ball'} kind
 */

/**
 * A BallEvent without the fields assigned at persistence time (matchId, seq, createdAt).
 * @typedef {Omit<import('@krikbuzz/shared').BallEvent, 'matchId' | 'seq' | 'createdAt'>} DeliveryDraft
 */

export {};
