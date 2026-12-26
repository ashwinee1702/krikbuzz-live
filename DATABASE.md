# Database (PostgreSQL via Prisma)

Schema: `apps/api/prisma/schema.prisma`. Migration: `apps/api/prisma/migrations/20261222000000_init/migration.sql` (**hand-written**, see "Migration status"). Seed: `apps/api/prisma/seed.js`.

## Models

```
users 1─* predictions          matches 1─* innings 1─* balls 1─* ai_commentary
users 1─* chat_messages        matches 1─* balls, predictions, chat_messages
```

Columns marked **+** go beyond the Batch 2 specification; they are needed by the simulator, replay or settlement.

| Table | Columns | Constraints / indexes |
|---|---|---|
| `users` | id, name, email, passwordHash, role (`FAN`\|`ADMIN`, default `FAN`), tokenVersion (raised on password change), createdAt, updatedAt | PK id; **unique email** (stored lower-cased) |
| `matches` | id (string, e.g. `demo`), name, status (`SCHEDULED`\|`LIVE`\|`COMPLETED`), currentInnings, createdAt, updatedAt; **+** oversPerInnings, lastSeq, engineState (JSONB) | index `status` |
| `innings` | id, matchId, inningsNumber, battingTeam, bowlingTeam, totalRuns, wickets, legalBalls, status (`IN_PROGRESS`\|`COMPLETED`); **+** target, createdAt, updatedAt | **unique (matchId, inningsNumber)**; FK matchId → matches ON DELETE CASCADE |
| `balls` | id, matchId, inningsId, seq, overNumber, ballNumber, batter, bowler, batterRuns, extraRuns, extraType, totalRuns, wicket, wicketType, isLegal, commentary, createdAt; **+** inningsNumber, nonStriker, playerOut, isBoundary, battingTeam, scoreRuns, scoreWickets, scoreLegalBalls, target, inningsEnded, result | **unique (matchId, seq)**; index (matchId, inningsNumber, overNumber); index inningsId; FKs matchId, inningsId → CASCADE |
| `predictions` | id, userId, matchId, innings, over, bucket (text, CHECK `0-5`\|`6-10`\|`11+`), points, status (`PENDING`\|`WON`\|`LOST`), createdAt; **+** updatedAt | **unique (userId, matchId, innings, over)**; index (matchId, innings, over, status); index (matchId, userId); FKs userId, matchId → CASCADE |
| `chat_messages` | id, userId, matchId, text, createdAt | index (matchId, createdAt); index userId; FKs → CASCADE |
| `ai_commentary` | id, ballId, commentary, createdAt | index ballId; FK ballId → balls CASCADE |

All foreign keys cascade on delete: removing a match removes its innings, balls, predictions, chat and AI commentary; removing a user removes their predictions and chat.

Enums: `Role`, `MatchStatus`, `InningsStatus`, `ExtraType` (`wide|no_ball|bye|leg_bye`), `WicketType` (`bowled|caught|lbw|run_out|stumped`), `PredictionStatus`. Cricket enums use lowercase identifiers so database values equal the strings used by the engine and API.

## Design decisions

**Delivery sequence.** `matches.lastSeq` is incremented inside the delivery transaction while the match row is locked (`SELECT … FOR UPDATE`). `seq` is therefore gapless and strictly increasing per match, and commit order equals `seq` order. `unique(matchId, seq)` is the backstop. Replay is `WHERE matchId = ? AND seq > ? ORDER BY seq LIMIT n`, served by that unique index.

**Cumulative innings numbers.** The demo match loops. Rather than adding a round column everywhere, `inningsNumber` is cumulative within a match: round 1 = innings 1 and 2, round 2 = innings 3 and 4, and so on. This keeps `unique(matchId, inningsNumber)` and "one prediction per user per match, innings and over" literally true forever. The API converts back to `round` + `innings` (1 or 2) via `splitInningsNumber`. `matches.currentInnings` holds the cumulative number (0 = not started).

**Over prediction buckets.** Runs conceded in an over, extras included: `0-5`, `6-10`, `11+`. Correct bucket 10 points, adjacent 3, otherwise 0. An over settles when its sixth legal ball is bowled (or the innings ends inside it) in the same transaction as that ball: `WON` + 10, or `LOST` + 3 or 0. `bucket` is a text column with a CHECK constraint, because Prisma enum members cannot be named `0-5` or `11+`. Prisma does not model CHECK constraints, so keep it if you ever regenerate the migration. The over total is `SUM(totalRuns)` of the stored balls, never an estimate.

**Simulator state.** `matches.engineState` (JSONB) holds the engine state including PRNG state, written in the same transaction as each ball, so a crash cannot desynchronise the engine from the ball log.

**Efficiency.** Leaderboard is one `GROUP BY` on `predictions` plus one for wins; settlement is two `UPDATE … WHERE` statements using the settlement index; ball paging uses the unique index with `LIMIT`.

## Migration status

**No database was available when this was written**, so `migration.sql` was written by hand to match `schema.prisma`, and a script cross-checked the two (7 tables, 75 columns, 12 indexes, 8 foreign keys, 7 enums, nullability and defaults all agreed). It has **never been applied to PostgreSQL**. Apply it:

```bash
npm run db:deploy -w @krikbuzz/api        # applies committed migrations (dev or prod)
```

If `npm run db:migrate -w @krikbuzz/api` (i.e. `prisma migrate dev`) then reports drift or wants a new migration, the hand-written SQL differs from what Prisma generates. Fix by regenerating: delete `apps/api/prisma/migrations/20261222000000_init`, run `npm run db:migrate -w @krikbuzz/api -- --name init` against an empty database, and commit the result.

## Seeding

`npm run db:seed` runs `prisma/seed.js`:

1. Creates the `demo` match (status `LIVE`, `currentInnings` 1, initial simulator state, innings 1 row) if missing.
2. Creates a development admin **only if** `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12+ chars) are set in the environment. There is no default admin. Skipped when `NODE_ENV=production` unless `ALLOW_ADMIN_SEED_IN_PRODUCTION=true`. An existing account is never modified and passwords are never printed.

## Not modelled yet

Match creation, player/team tables (names are strings), soft deletes, archival of `balls`, writers for `ai_commentary` (Gemini is a later batch).

## Simulator lifecycle and locking (Batch 3)

Every API instance starts a runner. It takes `pg_try_advisory_lock` for match `demo` on a dedicated `pg` connection; only the holder generates deliveries. Standbys retry every 500 ms and take over when that connection closes. The runner checks the connection before each tick. Shutdown waits for the current tick, then releases the lock.

Each delivery is one transaction: `SELECT ... FOR UPDATE` on the match, next `seq` from `lastSeq`, then innings, ball, match state and settlement. `unique(matchId, seq)` is the backstop. A failure rolls all of it back and nothing is published.

Limits: a session lock needs a direct or session-pooled connection (not PgBouncer transaction mode). A frozen or partitioned leader keeps the lock until PostgreSQL drops its connection. If the lock connection dies mid-tick, one overlapping delivery is possible, still with a unique `seq`. The admin simulate endpoint adds deliveries regardless of the lock.

## Cricket rules

- Wides and no-balls add 1 penalty run and are not legal balls. Strike rotates on odd runs actually run; ends swap after six legal balls. Innings end at 10 wickets, the over limit or the chased target.
- **Run out:** completed runs (0-3) count, off the bat or as byes, leg byes or wides. The new batter goes to the end where the wicket was broken and the survivor to the other; over-end swapping follows.
- **No-ball byes and leg byes:** `extraType` stays `no_ball`; `extraRuns` = 1 + byes; `byeRuns` / `legByeRuns` hold the breakdown (also filled for ordinary byes). Bat runs and byes cannot both occur.
- **Free hit:** the delivery after any no-ball. It continues through wides and further no-balls and ends with a legal ball or the innings. Only a run out stands; other dismissals are ignored. Stored in `engineState.freeHit` and `balls.freeHit`.
- **Not modelled:** penalty-run awards, overthrows, short runs, retirements, obstructing the field, hit the ball twice, batters crossing on a catch.

Migration `20261223000000_byes_free_hit` adds those three columns and backfills byes on old rows. Old no-ball rows keep zero byes.

## AI commentary (Batch 6)
ai_commentary.ballId is unique (migration 20261224000000_ai_commentary_unique).

## Batch 8
PredictionStatus gains VOID (over can no longer be bowled; excluded from leaderboard). Migrations 20261226000000 to 000200 add it, void already stranded rows (changes data: PENDING to VOID only) and add NOT VALID check constraints.
