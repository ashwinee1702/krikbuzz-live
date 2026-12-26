# Architecture

## Decisions

| Decision | Rationale |
|---|---|
| npm-workspaces monorepo (`apps/api`, `apps/web`, `packages/shared`) | One repo and install; Zod schemas, constants and JSDoc typedefs are shared so API and UI cannot drift. |
| Plain JavaScript (ES modules), no compile step | Requested stack is JavaScript (ES6+). The API runs directly on Node (`node --watch` in dev); relative imports carry explicit `.js` extensions. Types are documented with JSDoc and enforced at runtime with Zod. |
| Separate Express API (not Next.js route handlers) | Needs a long-lived process for WebSockets and the demo runner. |
| `ws` instead of Socket.IO | Plain `/ws?matchId&since` contract with seq-based replay; no need for rooms/fallbacks. |
| Prisma + PostgreSQL | Typed client, migrations, enums; raw SQL only for row locks. |
| bcryptjs | Pure JavaScript, no native build step. |

## Request flow

```
Browser ── REST ───────────────► Express ─► middleware ─► routes ─► services ─► Prisma ─► PostgreSQL
   ▲                                                                   │
   └── WebSocket /ws ◄── Hub ◄── event bus ◄───────────────────────────┘  (publish AFTER commit)
                                       ▲
                         demo runner / POST /simulate ─► appendNextDelivery()
```

## Backend layers (`apps/api/src`)

- `routes/` thin controllers: rate limit → auth → Zod validation → service → JSON.
- `services/` business logic and all DB access. No Express types.
- `middleware/` `requireAuth`, `requireAdmin`, `validate`, `errorHandler`.
- `lib/` logger (pino), errors, JWT sign/verify, rate-limit factory, Prisma client, event bus.
- `engine/` pure cricket simulator (no I/O). `ws/` hub + upgrade/replay. `ai/` provider interface.
- `config/env.js` validates every environment variable at startup and exits on bad configuration.

Errors: one handler maps Zod, `AppError`, body-parser and Prisma errors to `{error:{code,message,details?}}`. Unknown and database errors are logged server-side (pino, with Authorization/cookie headers redacted) and returned as generic messages.

## Authentication and authorization

- **Signup** creates only `FAN` accounts; the data object is built field by field and body schemas are `.strict()`, so `role`/`id` in a request is a 400, not a silently ignored field. bcryptjs, cost `BCRYPT_COST` (≥ 10 in production).
- **Login** uses one generic failure for wrong password and unknown email, with a dummy hash compare to equalise timing. Only failed attempts count against the per-IP limiter.
- **JWT**: HS256 pinned on verify, issuer checked, expiry enforced (`TOKEN_EXPIRED` vs `INVALID_TOKEN`). `JWT_SECRET` must be ≥ 32 chars and cannot be a `change-me…` placeholder.
- **Roles** are enforced server-side. `requireAuth` verifies the token; `requireAdmin` rejects non-admin tokens immediately and re-reads the role from the database for admin tokens, so demotion or deletion takes effect immediately. Only the seed script can create an admin, from environment variables.

## Delivery pipeline and consistency

`appendNextDelivery(matchId)` is one transaction:

1. `SELECT … FOR UPDATE` on the match row (serialises the demo runner, `/simulate` and any other instance).
2. Load `engineState`, run `stepDelivery`.
3. `seq = lastSeq + 1`; upsert the innings; insert the ball; update `lastSeq`, `currentInnings`, `status`, `engineState`.
4. If the over just ended (6th legal ball, or innings ended), settle that over's predictions from the stored balls.
5. Commit, **then** publish to the event bus.

`seq` is gapless and strictly increasing per match and commit order equals `seq` order, so readers never see N+1 before N; `unique(matchId, seq)` is the backstop. `GET …/balls` pages with `hasMore`/`nextSince`, so a client can never skip a delivery.

Predictions take `FOR SHARE` on the match row while validating, which conflicts with the writer's lock, so a prediction cannot be recorded for an over that is starting concurrently.

## WebSocket protocol

`/ws?matchId=<id>&since=<seq>` → `hello`, `ball`, `chat`, `error`. Connect = validate → register client in buffering mode → replay `seq > since` from the DB in pages → flush buffered live events (dropping `seq <= lastSentSeq`) → stream live. Heartbeat ping every 30 s; slow consumers are dropped; read-only channel.

## Cricket engine

Unchanged since Batch 1. Sampling (seeded PRNG) is separate from scoring (`applyOutcome`, pure and unit tested). Implemented: legal deliveries, wides, no-balls, byes/leg-byes, boundaries, wickets, strike rotation, over completion with bowler rotation, innings transitions, chase/targets, results, and a new round when a match finishes (the demo loops forever). Run-outs with completed runs, no-ball byes and free hits are covered; rule scope is in DATABASE.md. Squads are fixed and fictional.

## Security summary

Password hashing; JWT expiry; strong-secret enforcement; per-route rate limits (login: failed attempts only); exact-match CORS allowlist; 16 kB body limit; Helmet headers; strict Zod schemas with trimming, length limits, name character allowlist and control-character stripping; no raw SQL string concatenation (tagged templates only); ids and roles are never taken from request bodies. Known gaps: no refresh tokens, no email verification, no self-service password reset, `Origin` is checked on WebSocket only in production.

## WebSocket streaming

**Algorithm.** Each client has a cursor, starting at `since`. A single pump per client reads `seq > cursor` from PostgreSQL in pages of 200, sends in order and advances the cursor. Live balls use the same path, so there is no replay-to-live hand-over and no race: a ball committed during replay is simply a later row. `seq` is allocated under the match row lock, so a higher seq never commits before a lower one.

**Triggers.** A local publish, plus a poll every `WS_POLL_MS` (250) that reads `lastSeq` for subscribed matches. The poll carries balls to instances not running the simulator. Clients at the same position share one query.

**Buffer limits and recovery.** There is no in-memory ball queue. When a socket has more than `WS_MAX_BUFFERED_BYTES` (1,000,000) unsent, its cursor stops; after `WS_STALL_MS` (10 s) it is closed with 1013 and reconnects with `since`. A database error on a stream closes it with 1011; the client retries.

**Limits.** 500 connections and 100 per IP per instance (`WS_MAX_CONNECTIONS`, `WS_MAX_CONNECTIONS_PER_IP`), 1 KB inbound payload, 20 inbound messages per 10 s, ping every `WS_HEARTBEAT_MS` (30 s). Behind a proxy set `TRUSTED_PROXIES`.

## AI layer
src/ai/gemini.js (client), src/ai/features.js (grounding, moderation), src/services/ai.service.js (storage). The live feed never awaits AI.

## Gemini reliability
One retry layer in src/ai/gemini.js: 10 s per attempt, up to 2 retries with jittered backoff on network errors, timeouts, 408/500/502/503/504; 25 s total; 429 pauses calls 60 s.

innings end voids unbowled-over predictions inside the ball transaction.

## Redis
Redis carries wake-up signals for balls, chat fan-out and shared counters. It stores no history. Each instance streams balls from PostgreSQL by sequence, and also polls, so a lost signal only delays delivery. Publishing happens after commit and is not retried. Chat published during an outage is not forwarded to other instances; clients see it when they reload history. The simulator already uses a PostgreSQL advisory lock.

single bounded shutdown path (src/lib/shutdown.js); request IDs in logs and X-Request-Id.


## Delivery across instances
A ball is committed to PostgreSQL first, then announced locally and (if `REDIS_URL` is set) through Redis pub/sub. The remote message is only a wake-up: each instance reads balls after each client's cursor from PostgreSQL. A periodic poll covers Redis outages. Chat payloads travel through Redis and are not replayed; the web client refetches the latest 50 messages after reconnecting.
