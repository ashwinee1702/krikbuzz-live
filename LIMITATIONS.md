# Remaining limitations

## Not yet verified
See TESTING.md. The main ones: standard Prisma engine, real Gemini, Docker, Windows.
If `npx prisma migrate dev` reports drift from the hand-written migrations, do not accept a reset on a database with data.

## Features not built
- One match (`demo`) only; no screen to create or manage matches.
- No self-service "forgot password" email, email verification or account deletion. An operator can reset a password.
- Match history lists the 40 most recent innings.

## Behaviour to know
- Without a Gemini key, chat accepts only simple English cricket words (`CHAT_FAIL_CLOSED=true`).
- Signup reveals whether an email is registered.
- If the API is down at logout, only this browser is signed out; the token works until it expires or the password is changed.
- Login limits are per IP, not per account. The general 300/min limit is per instance.
- Between demo rounds, a prediction stays pending if no further ball is ever bowled.
- Grounding checks on AI commentary are heuristic.

## Dependencies
`npm audit` reports 4 high advisories in `effect` and `deepmerge-ts`, pulled in by the Prisma 6 CLI's config loader. Fixing them needs a change of Prisma version, which was not made.
`package.json` overrides `postcss` to a patched release. Generate or update the lockfile with npm 11 (`npx npm@11 install`): npm 10 can crash while resolving these packages from scratch, though `npm ci` with the committed lockfile works.
