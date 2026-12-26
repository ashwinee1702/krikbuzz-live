# Windows installation and validation (PowerShell)

Needs Node 22.12+, Docker Desktop (running) and Google Chrome. Ports 3000, 4000, 5432 and 6379 must be free.
Use a disposable database. Stop at the first failure and keep the output. You do not need to edit source code.

## 1. Install
```powershell
cd <unzipped folder>
node -v
npm ci                      # uses the committed package-lock.json; also runs prisma generate
npm run test:node           # dependency-free checks
```

## 2. Configure
```powershell
Copy-Item .env.example .env
Copy-Item apps/web/.env.example apps/web/.env.local
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
notepad .env
```
In `.env` set:
- `JWT_SECRET`: the value printed above.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12+ characters).
- `TEST_REDIS_URL=redis://localhost:6379` (uncomment it).
- `GEMINI_API_KEY`: optional. Without it, most chat messages are refused (see LIMITATIONS.md).

## 3. Database, tests, build
```powershell
npm run db:up               # PostgreSQL and Redis
npm run db:deploy           # applies 9 migrations
npm run db:seed
npm run test:db:migrate -w @krikbuzz/api
npm test                    # expect 174 passed, none skipped
npm run lint
npm run build
```

## 4. Browser check, then run the app
```powershell
$env:CHROME_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe"
npm run test:e2e            # starts the API and web app itself; expect 16 PASS lines
npm run dev                 # web http://localhost:3000, API http://localhost:4000
```
By hand: sign up, predict, chat, Ask, match history and summary, rankings, profile, change password, log out, log in.
Then run `docker compose stop redis`, confirm the score keeps updating, and `docker compose start redis`.

With a Gemini key, `node --env-file=.env apps/api/scripts/gemini-smoke.js` makes one real call (uses quota).

## Forgotten password
With the database running:
```powershell
npm run user:password -- someone@example.com
```
Type the new password at the prompt (it is not shown). All sessions for that account are signed out.
`npm run db:seed` never changes an existing account, so editing `ADMIN_PASSWORD` in `.env` does not reset it.

In the production Compose stack:
```powershell
docker compose -f docker-compose.prod.yml --env-file .env.prod exec api node apps/api/scripts/set-password.js someone@example.com
```

## 5. Production images (stop `npm run dev` first)
```powershell
@"
POSTGRES_PASSWORD=local-validation-only
JWT_SECRET=$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")
COOKIE_SECURE=false
"@ | Set-Content -Encoding ascii .env.prod
docker compose -f docker-compose.prod.yml --env-file .env.prod up --build -d --wait api web
curl.exe -fsS http://localhost:4000/api/health/ready
curl.exe -fsS -o NUL http://localhost:3000/
docker compose -f docker-compose.prod.yml --env-file .env.prod down
```
`down` keeps the volumes. Delete `.env.prod` afterwards.

## Stop
`Ctrl+C`, then `docker compose down` (add `-v` to delete the local database).
