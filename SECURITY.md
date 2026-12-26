# Security
## Controls
JWT verification with expiry; bcrypt passwords; ADMIN re-read from the database; strict body schemas; parameterised SQL; per-IP rate limits; TRUSTED_PROXIES (see README); chat fails closed; public AI budget (PUBLIC_AI_PER_MINUTE, default 30 per process); abusive display names rejected at signup and masked on leaderboard.
## Known open issues
- Ask and summary are anonymous. The budget caps cost but one caller can use it up, pushing others to rule-based answers.
- Name and chat filters are English-only and narrow.
- Rate limits and budgets are per process and reset on restart.
- The WebSocket feed (balls, chat) is public by design.
- Without an edge proxy, web users share one IP for rate limits.

## Redis
Redis down: chat limit becomes per instance (up to 5 x instances); AI follows REDIS_AI_FALLBACK; moderation is unaffected and stays fail-closed. Redis messages are trusted input, so keep Redis private. Login, general limits and the Gemini 429 cooldown are still per instance.

images run as non-root; .env is excluded from build context; log redaction covers passwords, tokens and keys. The compose file publishes plain HTTP and is for local or behind-TLS use.


Batch 14 reviewed auth, JWT, admin checks, cookies, origin checks, CORS, trusted proxies, log redaction and WebSocket limits by reading the code. This was not a penetration test.

## Actual behaviour and residual risks
- The match WebSocket is public and read-only; inbound messages are rate limited. The `Origin` allowlist applies in production only, and clients without an Origin are accepted.
- Login, signup and general API limits are per process and per IP. Only chat limits and the public AI budget are shared through Redis.
- Behind the web proxy every user shares the web server's IP unless `WEB_TRUST_PROXY=true` (web) and `TRUSTED_PROXIES` (API) are set, so one user's failed logins can lock out others.
- Logout revokes the current token. A password change or operator reset ends all other sessions.
- Gemini chat moderation and ball commentary are not counted against `PUBLIC_AI_PER_MINUTE`.

## Passwords
- Changing a password requires the current one; only failed attempts are limited, per account.
- Tokens carry `users.tokenVersion`, checked on every protected request. The public WebSocket feed is unaffected.

## Batch 15
- `POST /api/auth/logout` revokes the current token (table `revoked_tokens`), checked on every protected request; a failed lookup rejects. Logout leaves other sessions signed in. Tokens with no id cannot be logged out, but a password change ends them.
- If the API is unreachable at web logout, the cookie is deleted but the token stays valid until expiry (`revoked: false`).
- Login and signup limits are shared through Redis; during an outage each instance counts on its own.
- New passwords over 72 bytes are refused (bcrypt would truncate them).
- Signup still reveals that an email is registered (`ACCOUNT_EXISTS`), limited per IP.
- AI budgets per minute: Ask, summaries, moderation and commentary are separate. One budget unit can cost up to 1 + retries HTTP calls.
