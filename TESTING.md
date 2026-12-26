# Testing

| Command | What it is | External services |
|---|---|---|
| `npm test` | Vitest, 174 tests. Database and Redis suites are real integration tests; Gemini is mocked | PostgreSQL (`TEST_DATABASE_URL`), Redis (`TEST_REDIS_URL`) |
| `npm run test:node` | 29 checks with stand-ins for Prisma, `ws` and Redis. Not integration tests | none |
| `npm run test:e2e` | 16 browser steps against the real API and web app | seeded disposable database, built web app, Chrome |
| `apps/api/scripts/two-instance-check.js` | Two API instances with a Redis outage (CI) | two running APIs, Redis |
| `apps/api/scripts/load-test.js` | 50 WebSocket clients | running API |
| `apps/api/scripts/gemini-smoke.js` | One real Gemini call | API key |

React components have no unit tests; they are covered only by the browser flow. ESLint does not cover JSX.

## Last run (Linux, Node 22, PostgreSQL 16, Redis 7, Chromium)
**Passed:** `npm ci` from the lockfile; all 9 migrations applied by `prisma migrate deploy`; a database built from `schema.prisma` matched the migrated one (columns, indexes, foreign keys); 174 Vitest tests, none skipped, three runs; 29 `test:node`; lint; `next build`; 16 browser steps; the password recovery script, piped and in a terminal.

**From the earlier Batch 17 run, not repeated:** SIGTERM shutdown and restart, the two-instance Redis outage check, screenshots of pages at 375, 768 and 1280 px, and the live app against a fake Gemini (success, 503, hang).

**Substitution:** Prisma's engine download was blocked. Database runs used a temporary copy with `engineType = "client"` and `@prisma/adapter-pg`; migrations ran through Prisma's JavaScript engine, with a two-line type-mapping patch to the adapter in `node_modules`. None of this is in the delivered project, whose **standard engine has not been run**.

**Not run:** real Gemini, Docker image builds and Compose, GitHub Actions, Windows, Firefox/Safari, screen reader, load test.
