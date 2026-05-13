# Career dashboard API (Cloudflare Worker)

SSR-less HTTP API meant to run as a **[Cloudflare Worker](https://developers.cloudflare.com/workers/)** with **D1** (hosted SQLite): **Hono**, **Drizzle ORM (D1)**, **JWT session in an httpOnly cookie**, scoped REST for users, companies, and job applications.

The previous Node/Express + file-SQLite variant was replaced because Workers cannot mount a POSIX SQLite file path the same way; D1 keeps you on SQLite-compatible SQL without operating your own DB server.

## Stack

| Concern | Choice |
|---------|--------|
| Runtime | Workers (V8 isolates, fetch handler) |
| HTTP | [Hono](https://hono.dev/) |
| Database | Cloudflare **D1** + `drizzle-orm/d1` |
| Migrations | `migrations/*.sql` via **Wrangler** (`wrangler d1 migrations apply`) |
| Passwords | **PBKDF2-SHA256** via Web Crypto (Worker-safe; existing bcrypt hashes are **not** accepted) |
| Session | JWT in **`career_session`** cookie (same contract as before) |

## Prerequisites

- Node.js **20+**
- A Cloudflare account (for production D1 + deploy)

## Configure

### 1. D1 database

Create a remote D1 database (run **only this line**, nothing after it):

```bash
npx wrangler d1 create career-dashboard
```

If `create` fails because the name is taken, list existing DBs and reuse the UUID from the listing:

```bash
npx wrangler d1 list
```

Get the **`database_id`** (UUID). **Do not paste** instructional text onto the same line as the command (Wrangler treats it as unknown arguments):

```bash
npx wrangler d1 info career-dashboard
```

Optional JSON (easier to copy the id):

```bash
npx wrangler d1 info career-dashboard --json
```

Put that **`database_id`** into `wrangler.toml` (`[[d1_databases]]`).

The local dev server still works without a valid remote ID for `--local`, but **`database_id` must be real before production deploy.**

**Why “Unknown arguments” errors happen:** Commands were copied with words after the DB name without a shell comment. For example, `npx wrangler d1 create career-dashboard only if …` passes `only`, `if`, … to Wrangler. Lines like `wrangler … # note here` sometimes break paste as well—in doubt, **type the command manually** or copy **only** the single line inside the fenced block above.

### 2. Secrets & local vars

- **Production / preview secrets:** `SESSION_SECRET` (≥32 characters):

  ```bash
  npx wrangler secret put SESSION_SECRET
  ```

- **Local dev:** copy [.dev.vars.example](.dev.vars.example) → `.dev.vars` (ignored by git) and put the same secret shape there.

### 3. Wrangler vars

[`wrangler.toml`](wrangler.toml) includes `[vars]` for `ENVIRONMENT`, `CORS_ORIGINS`, etc. Tune `CORS_ORIGINS` to match your Vite dev server and SPA origin (`credentials: "include"`).

## Migrate D1 schema

SQL lives in [`migrations/`](migrations/) (applied in lexicographic order).

```bash
# Local persistence used by wrangler dev
npx wrangler d1 migrations apply career-dashboard --local

# Production / remote D1 (after linking the real database_id)
npx wrangler d1 migrations apply career-dashboard --remote
```

**Workers never run migrations on each request.** Apply them in CI or before deploying.

After changing [`src/db/schema.ts`](src/db/schema.ts):

```bash
npm run db:generate
```

Drizzle writes SQL under `drizzle/` plus metadata. Fold new statements into a **new sequential file** under `migrations/` (or adjust your workflow) before running `wrangler d1 migrations apply`.

## Run locally

```bash
npm install
cp .dev.vars.example .dev.vars
# set SESSION_SECRET
npx wrangler d1 migrations apply career-dashboard --local
npm run dev
```

Default dev URL from Wrangler is usually `http://127.0.0.1:8787`.

## Deploy

```bash
npx wrangler d1 migrations apply career-dashboard --remote
npm run deploy
```

Ensure `SESSION_SECRET`, `ENVIRONMENT`, and `CORS_ORIGINS` suit production (often via `[vars]` overrides / dashboard or `[env.NAME]` sections in `wrangler.toml`).

### GitHub / Cloudflare Builds: `code: 10181` (D1 not found)

If CI runs `npx wrangler deploy` and you see **“D1 binding 'DB' references database '00000000-…' which was not found”** (HTTP **10181**), the `database_id` in `wrangler.toml` is still a **placeholder** or points at a database in another account.

1. From the same Cloudflare account as CI: **`npx wrangler d1 list`**. Create the DB only if missing: **`npx wrangler d1 create career-dashboard`** (that line only — see “Configure → D1” for paste pitfalls).
2. **`npx wrangler d1 info career-dashboard`** or **`… --json`** — copy **`database_id`** into `wrangler.toml` → `database_id`, commit, and push.
3. **`npx wrangler d1 migrations apply career-dashboard --remote`** at least once for that database.

The placeholder UUID is only meaningful for some local-only flows; **remote deploy always needs a real id** that exists in your account.

## Authentication

Session model is unchanged conceptually:

- **`POST /auth/register`** and **`POST /auth/login`** set `career_session` (httpOnly, SameSite=Lax, `Secure` when `ENVIRONMENT=production` unless `COOKIE_SECURE` overrides).
- **`POST /auth/logout`** clears it.

Use `fetch(url, { credentials: "include" })` from an origin listed in `CORS_ORIGINS`.

## REST routes & JSON conventions

Same surface as before: camelCase bodies; statuses `Saved | Applied | Interviewing | Offer | Rejected`.

| Method | Path | Notes |
|--------|------|--------|
| GET | `/health` | |
| POST | `/auth/register` | |
| POST | `/auth/login` | |
| POST | `/auth/logout` | |
| GET | `/me` | requires cookie |
| CRUD | `/companies`, `/job-applications` | scoped to `user_id` |

Examples: [examples/http/api.http](examples/http/api.http). Set `@baseUrl` to your Wrangler dev URL (`http://127.0.0.1:8787` locally).

### curl quickstart (local Worker)

```bash
API=http://127.0.0.1:8787

curl -sS "$API/health"

curl -sS -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"password12","displayName":"Dev"}' \
  "$API/auth/register"

curl -sS -b cookies.txt "$API/me"
```

## Security notes

- PBKDF2-SHA256 (210k iterations) instead of bcrypt; **re-register** accounts from the Express prototype.
- Drizzle parameterized SQL only; hashes never exposed in responses.
- Add **rate limiting at the Cloudflare edge** (or WAF rules) beyond what a single isolate can reliably enforce globally.

## License

Private / personal use.
