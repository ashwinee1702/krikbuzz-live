# Deployment

**Compose:** set `POSTGRES_PASSWORD`, `JWT_SECRET`, `WEB_ORIGIN` in an untracked `.env`, then `docker compose -f docker-compose.prod.yml --env-file .env up --build`. Migrations run in the `migrate` service first.

**Other hosts / separate services:** build each Dockerfile from the repository root. API needs DATABASE_URL, JWT_SECRET, WEB_ORIGIN (and REDIS_URL for several instances). Web needs build args NEXT_PUBLIC_API_URL / NEXT_PUBLIC_WS_URL (https/wss) and runtime API_INTERNAL_URL. Run `prisma migrate deploy` (the `build` image stage) once per release, before starting the API. Probe `/api/health` (liveness) and `/api/health/ready`.

**Secrets:** use the host's secret store; never bake them into images. Put TLS and a proxy in front; see README "Trusted proxies".

**Backup:** `pg_dump -Fc` on a schedule, store off the host, and rehearse `pg_restore`. Redis holds no data that needs restoring.

## Upgrading an existing database
- Back up, then run `prisma migrate deploy` before starting the new API. There are no down migrations.
- `20261227000000_revoked_tokens` and `20261228000000_user_token_version` are required: protected routes and login fail without them.
- `20261226000300_prediction_history_index` builds an index with a write lock on `predictions`.
- `ai_commentary_unique` fails if duplicate rows already exist; `void_stranded_predictions` marks never-bowled pending predictions VOID.
- Set `COOKIE_SECURE=false` only for plain-HTTP local use.
