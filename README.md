# Krikbuzz Live

Real-time cricket match centre: REST API + WebSocket stream + Next.js UI, driven by a ball-by-ball cricket simulator that keeps an always-live match (`demo`) running.

> **Status:** development complete for local validation; not production-ready. What has and has not been run is in [TESTING.md](TESTING.md). Windows setup: [WINDOWS_INSTALL.md](WINDOWS_INSTALL.md). Scope and open items: [COMPLETION_REPORT.md](COMPLETION_REPORT.md), [LIMITATIONS.md](LIMITATIONS.md).

## Stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 15 (App Router), React 19, JavaScript (JSX), Tailwind CSS 3 |
| Backend | Node.js 20.19+ or 22.12+, Express 4, JavaScript (ES modules), REST |
| Realtime | `ws` WebSockets at `/ws` |
| Database | PostgreSQL 16, Prisma 6 |
| Auth | JWT (HS256) + bcryptjs |
| Validation | Zod (shared between API and web) |
| Tests | Vitest |
| Redis, Gemini | Both optional. Without them: single-instance delivery, and rule-based or local fallbacks |

## Run locally

Requires Node 22.12+ (or 20.19+) and Docker (or your own PostgreSQL 14+).

```bash
npm ci                                        # also runs `prisma generate`

cp .env.example .env
#  edit .env:
#    JWT_SECRET=<output of: openssl rand -hex 32>      (required; placeholders are rejected)
#    optional dev admin for the seed:  ADMIN_EMAIL=you@example.com  ADMIN_PASSWORD=<12+ chars>
cp apps/web/.env.example apps/web/.env.local

npm run db:up                                 # PostgreSQL and Redis in Docker (also creates krikbuzz_test)
npm run db:deploy                             # applies the committed migrations
npm run db:seed                               # demo match (+ admin if ADMIN_* are set)

npm run dev                                   # API :4000, web :3000
```

Try it:

```bash
curl localhost:4000/api/health                                  # {"status":"ok"}
curl localhost:4000/api/matches
curl "localhost:4000/api/matches/demo/balls?since=0&limit=5"

curl -X POST localhost:4000/api/auth/signup -H 'Content-Type: application/json' \
  -d '{"email":"fan@example.com","password":"securepassword","name":"Cricket Fan"}'
```

If your Postgres volume already existed before `docker/initdb` was added, create the test DB once:
`docker compose exec db createdb -U krikbuzz krikbuzz_test`.

## Tests

```bash
npm run test:node                             # no install needed (Node 22+)
npm test                                      # all Vitest suites
```

| Suite | Needs | Notes |
|---|---|---|
| `engine`, `schemas`, `auth.middleware`, `http`, `rateLimit` | nothing external | run anywhere after `npm install` |
| `api.integration` | PostgreSQL via `TEST_DATABASE_URL` | **skipped automatically if unset**; refuses to run if it equals `DATABASE_URL` |

For the integration suite: set `TEST_DATABASE_URL` in `.env` (the example file already points at `krikbuzz_test`), run `npm run test:db:migrate -w @krikbuzz/api`, then `npm test`.

## Scripts (repo root)

| Command | What it does |
|---|---|
| `npm run dev` | API (`node --watch`) + web (`next dev`) |
| `npm run build` | `next build` (the API has no build step) |
| `npm test` | Vitest |
| `npm run format` | Prettier (run once; converted files were machine-formatted) |
| `npm run db:up` / `db:deploy` / `db:migrate` / `db:seed` / `db:generate` | Database workflows |
| `npm run test:db:migrate -w @krikbuzz/api` | Migrate the test database |

## Layout

```
apps/api         Express API, WebSocket server, simulator, Prisma schema + migration + seed, tests
apps/web         Next.js frontend (home, live match, predict, ask, history, rankings, profile, admin)
packages/shared  Zod schemas, constants, helpers, JSDoc types
docker/initdb    Creates the test database on first Postgres start
```

Docs: [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE.md](DATABASE.md), [API.md](API.md), [DEPLOYMENT.md](DEPLOYMENT.md).

## Security notes

No default admin exists. The seed creates an admin only from `ADMIN_EMAIL`/`ADMIN_PASSWORD` in your environment. Admin-only routes check the role on the server (and re-read it from the database). Set `NODE_ENV=production`, a strong `JWT_SECRET`, `WEB_ORIGIN` and `TRUSTED_PROXIES` for any real deployment.

## Match simulator

It starts with the API (`npm install`, `npm run db:up`, `npm run db:deploy`, `npm run dev`). `DEMO_RUNNER_ENABLED=false` turns it off; `DEMO_TICK_MS` (default 2500, max 3000) sets the pace. Keep the default: at 3000, timer and database latency push gaps past 3 seconds. Lifecycle and locking: [DATABASE.md](DATABASE.md). Test status: [TESTING.md](TESTING.md).

Scoring rules are in [DATABASE.md](DATABASE.md#cricket-rules). Run rate is `runs * 6 / legalBalls`.

## Live streaming

The web client resumes from its last processed seq, ignores duplicates, reconnects on a gap, on close or after 45 s of silence, and reloads if server history was reset. Server design and limits: [ARCHITECTURE.md](ARCHITECTURE.md).

## Web app

`npm run dev` starts API and web (http://localhost:3000). Copy `apps/web/.env.example` to `apps/web/.env.local` to change URLs. The API's `WEB_ORIGIN` must match the web origin. See "Trusted proxies" below.

Pages: `/matches/demo`, `/matches/demo/predict` (login), `/matches/demo/ask`, `/login`, `/signup`, `/admin` (ADMIN). Create an admin with `ADMIN_EMAIL` and `ADMIN_PASSWORD` before `npm run db:seed`.

Browser check: with a disposable, migrated and seeded database configured in `.env` (including the admin variables), ports 3000/4000 free: `npm run build`, then `CHROME_PATH=/path/to/chrome npm run test:e2e`.

## AI features
Set `GEMINI_API_KEY` in `.env` (see `.env.example`), then apply migrations (`npm run db:deploy -w @krikbuzz/api`).
- Commentary: generated after publishing, stored once per ball in `ai_commentary`; falls back to the engine line. Shown under each delivery in the live feed.
- Ask the Match: uses current-innings facts only; rule-based fallback.
- Chat moderation: local rules, then Gemini; rejected messages get HTTP 422.
- Summary: `GET /api/matches/:id/innings/:n/summary`.
- Cost controls: timeout, token caps, cache, up to two retries, 60 s pause after HTTP 429, two concurrent commentary jobs.
- Security: key stays server-side; prompts and keys are not logged. Grounding checks are heuristic (numbers, names).

### Hardening notes
- Ask the Match and summaries show only server-built sentences; Gemini picks which. It can pick a true but irrelevant one.
- Chat moderation responses: **422 `MESSAGE_REJECTED`** means the message was judged abusive; rewording is needed. **503 `MODERATION_UNAVAILABLE`** means it could not be judged (no key, timeout, quota, invalid reply); it may be fine, so retry later.
- `CHAT_FAIL_CLOSED=true` (default): when AI moderation is unavailable, only messages made entirely of a small list of **English** cricket words are posted. So without a Gemini key, most chat gets 503. `false` posts anything the local block list does not catch; that list is narrow, so some abuse can pass.
- AI commentary is free text with heuristic checks, shown under the recorded line and labelled "AI".
- Real API check: `apps/api/scripts/gemini-smoke.js`.

## Run and test on Windows
Follow [WINDOWS_INSTALL.md](WINDOWS_INSTALL.md). With the demo running, `node apps/api/scripts/load-test.js` opens 50 WebSocket clients.

## Trusted proxies
- Local development: leave `TRUSTED_PROXIES` empty and `WEB_TRUST_PROXY` unset. All web-app users then share the web server's IP for rate limits, including failed logins.
- Production: put an edge proxy that **overwrites** `X-Forwarded-For` in front of the web app, set `WEB_TRUST_PROXY=true` on the web app, and set `TRUSTED_PROXIES` on the API to the exact addresses of the web server and any proxy that calls the API (same host: `127.0.0.1,::1`).
- `TRUST_PROXY` (hop count) was removed; a value above 0 stops the API at startup.

Security decisions and open issues: see SECURITY.md.

## Redis
`docker compose up -d redis`, then set `REDIS_URL`. In production use a private, password-protected `rediss://` URL.

## CI and deployment
See DEPLOYMENT.md. CI uses throwaway PostgreSQL and Redis and fails on skipped tests. ESLint covers API, shared and e2e code, not JSX.


## Frontend
Dark mobile-first UI with bottom navigation, a scorecard derived from ball events, match history, global rankings and profile statistics. The live scorecard covers the current innings; earlier innings are under Match history. No team logos.

## Release validation
See [WINDOWS_INSTALL.md](WINDOWS_INSTALL.md) and [LIMITATIONS.md](LIMITATIONS.md).

Feature status and limitations: [COMPLETION_REPORT.md](COMPLETION_REPORT.md).
