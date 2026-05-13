# AI context: career-dashboard-server

Use this file for quick orientation when working in this repository or when wiring a client (e.g. the React/Vite SPA in another repo).

## What this is

A **REST API** for a personal career dashboard: **users**, **companies**, and **job applications**. It is the **source of truth** for persisted data. It runs as a **Cloudflare Worker**, uses **D1** (managed SQLite), and does **not** serve the frontend.

## Stack (mental model)

| Layer | Technology |
|-------|------------|
| HTTP | **Hono** (`src/index.ts` exports the app; Wrangler uses fetch-style handling) |
| DB | **Cloudflare D1** + **Drizzle ORM** (`drizzle-orm/d1`) |
| Schema | **Drizzle** SQLite-style tables in `src/db/schema.ts` |
| SQL migrations | Versioned files under `migrations/`; applied with **Wrangler**, not at request time |
| Validation | **Zod** in `src/validation/schemas.ts` |
| Users | **`users.id`** INTEGER `AUTOINCREMENT`; **`users.pass`** plaintext (login equals string compare)—**weak security**, easy manual `INSERT` in D1 |
| Session | **Signed JWT** in an **httpOnly** cookie named `career_session` (`sub` = string form of numeric `users.id`) |

## Entry and routing

- **`src/index.ts`** defines the Hono app: global `injectDb`, CORS, error handler, and mounts:
  - `/auth/*` — public
  - `/me`, `/companies/*`, `/job-applications/*` — require session cookie
- **`src/middleware/auth.ts`** — `injectDb` (attach Drizzle to context), `requireAuth` (JWT cookie → resolve numeric `users.id`, load row from D1).

Detailed handlers live in **`src/routes/`** (`auth.ts`, `companies.ts`, `jobApplications.ts`).

## Configuration

- **`wrangler.toml`** — Worker name, `main`, `compatibility_date`, **`[vars]`** (e.g. `CORS_ORIGINS`, `ENVIRONMENT`, `SESSION_MAX_AGE_MS`), and **`[[d1_databases]]`** binding **`DB`** → `database_name`, `database_id`, `migrations_dir`.
- **Secrets** — `SESSION_SECRET` must be long (≥32 chars). Production: `wrangler secret put SESSION_SECRET`. Local dev: **`.dev.vars`** (see `.dev.vars.example`; gitignored).
- **`src/bindings.ts`** — Types and small helpers: `parseCorsOrigins`, `sessionMaxAgeMs`, `cookieSecure` (aligned with `ENVIRONMENT` / optional `COOKIE_SECURE`).

Agents should not assume `process.env` via dotenv; Workers use **Wrangler bindings and vars**.

## Database and migrations

- Runtime access: **`c.env.DB`** → `getDb` in `src/db/db.ts`.
- **Migrations are not run automatically on each request.** Apply explicitly:
  - Local: `npm run db:migrate:local` (or `wrangler d1 migrations apply career-dashboard --local`)
  - Remote: `npm run db:migrate:remote` before/after deploy as appropriate
- Migration SQL lives in **`migrations/`**. Schema source of truth for Drizzle is **`src/db/schema.ts`**. **`0001_user_auto_id_plain_pass.sql`** replaces the older UUID user model (drops dependent tables)—see README.
- Manual user row: `INSERT INTO users (email, pass) VALUES ('a@b.com','secret');` — **`user_id`** in other tables references INTEGER `users.id`.

## Authentication (critical for frontend agents)

- **Cookie name:** `career_session` (httpOnly, SameSite=Lax; `Secure` follows production-style settings).
- **`POST /auth/register`** / **`POST /auth/login`** accept JSON **`password`**; stored in column **`pass`** (plaintext). Cookies + **`{ user }`** response omit `pass`.
- **`user.id`** in JSON responses is a **number** (not a string UUID).
- **Logout** clears the cookie (`POST /auth/logout`).

**Frontend must:**

1. Call the API with **`credentials: 'include'`** (`fetch` / axios `withCredentials: true`).
2. Ensure the SPA origin is listed in **`CORS_ORIGINS`** in `wrangler.toml` (comma-separated).

Session signing uses **`jose`** (`src/auth/session.ts`); the secret is **`SESSION_SECRET`**.

## API surface (high level)

All JSON uses **camelCase** field names in requests and responses.

| Method | Path | Auth |
|--------|------|------|
| GET | `/health` | No |
| POST | `/auth/register` | No |
| POST | `/auth/login` | No |
| POST | `/auth/logout` | No (clears cookie if present) |
| GET | `/me` | Yes |
| GET/POST | `/companies`, `/companies/:id` via PATCH/DELETE | Yes |
| GET/POST/PATCH/DELETE | `/job-applications`, `/job-applications/:id` | Yes |

**Job application `status`** must be one of: `Saved`, `Applied`, `Interviewing`, `Offer`, `Rejected`.

**Companies / applications** scoped by numeric **`user_id`** matching **`users.id`**.

## Authorization model

Every query for companies and job applications is constrained to the **authenticated user** (`user_id` / ownership checks). There is no admin role in v1.

## Local dev quick reference

```bash
npm install
cp .dev.vars.example .dev.vars   # set SESSION_SECRET
npm run db:migrate:local
npm run dev                       # default Wrangler dev URL often http://127.0.0.1:8787
```

## Gotchas for agents

1. **Not Node/Express** — no `app.listen`, no file-based SQLite path; use D1 and Wrangler.
2. **Plaintext `users.pass`** — no PBKDF2/bcrypt anymore; unacceptable for hostile users unless you revert to hashing yourself.
3. **Migrations** — must be applied via Wrangler; failing to migrate local/remote D1 causes missing-table errors.
4. **`database_id` in `wrangler.toml`** — must be your real D1 UUID (`npx wrangler d1 info career-dashboard`). The repo placeholder causes Cloudflare / GitHub Builds to fail with **API `code: 10181`** until you commit the correct id and run `wrangler d1 migrations apply … --remote`.
5. **Rate limiting** — not implemented as a global distributed limiter in app code; rely on Cloudflare dashboard / WAF if needed.
6. **Longer docs** — see **`README.md`** for deploy, D1 setup, Git build error 10181, manual user SQL, and curl/HTTP examples (`examples/http/api.http`).

## File map (where to look)

| Path | Role |
|------|------|
| `src/index.ts` | App assembly, CORS, route mounts |
| `src/bindings.ts` | Env typing + CORS/cookie helpers |
| `src/db/schema.ts` | Tables, indexes, relations |
| `src/db/db.ts` | `getDb(D1Database)` |
| `src/auth/session.ts` | JWT cookie helpers |
| `src/middleware/auth.ts` | DB injection + auth gate |
| `src/routes/*.ts` | REST handlers |
| `src/validation/schemas.ts` | Zod schemas |
| `migrations/` | D1 SQL migrations |
| `wrangler.toml` | Worker + D1 + vars |

When in doubt, start from **`src/index.ts`** and follow **`src/routes/`** into **`src/db/schema.ts`** and **`src/validation/schemas.ts`**.
