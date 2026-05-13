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
| Passwords | **PBKDF2-SHA256** (Web Crypto), not bcrypt—see “Gotchas” |
| Session | **Signed JWT** in an **httpOnly** cookie named `career_session` |

## Entry and routing

- **`src/index.ts`** defines the Hono app: global `injectDb`, CORS, error handler, and mounts:
  - `/auth/*` — public
  - `/me`, `/companies/*`, `/job-applications/*` — require session cookie
- **`src/middleware/auth.ts`** — `injectDb` (attach Drizzle to context), `requireAuth` (JWT cookie → load user from D1).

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
- Migration SQL lives in **`migrations/`**. Schema source of truth for Drizzle is **`src/db/schema.ts`**. After schema edits, `npm run db:generate` emits SQL under `drizzle/`—you still need a coherent workflow to add new files under `migrations/` for Wrangler (see root `README.md`).

## Authentication (critical for frontend agents)

- **Cookie name:** `career_session` (httpOnly, SameSite=Lax; `Secure` follows production-style settings).
- **Login / register** set the cookie **and** return JSON `{ user }` (no password hash).
- **Logout** clears the cookie (`POST /auth/logout`).
- **Authenticated routes** expect the browser to **send the cookie** on same-site or allowed origins.

**Frontend must:**

1. Call the API with **`credentials: 'include'`** (`fetch` / axios `withCredentials: true`).
2. Ensure the SPA origin is listed in **`CORS_ORIGINS`** in `wrangler.toml` (comma-separated). Wildcard `*` cannot be used with credential cookies in a useful way; the server echoes an allowed origin.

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

**Job applications** must reference either **`companyId`** (UUID of a company owned by the user) or **`companyName`** (free text), per validation rules in `src/validation/schemas.ts` and handlers in `src/routes/jobApplications.ts`.

**Companies** are always scoped by **`user_id`** on the server; IDs in URLs are UUIDs.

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
2. **Password hashes** — **PBKDF2** format in `src/auth/password.ts`. Do not expect **bcrypt** compatibility with older prototypes.
3. **Migrations** — must be applied via Wrangler; failing to migrate local/remote D1 causes missing-table errors.
4. **`database_id` in `wrangler.toml`** — must be your real D1 UUID (`npx wrangler d1 info career-dashboard`). The repo placeholder causes Cloudflare / GitHub Builds to fail with **API `code: 10181`** until you commit the correct id and run `wrangler d1 migrations apply … --remote`.
5. **Rate limiting** — not implemented as a global distributed limiter in app code; rely on Cloudflare dashboard / WAF if needed.
6. **Longer docs** — see **`README.md`** for deploy, D1 setup, Git build error 10181, and curl/HTTP examples (`examples/http/api.http`).

## File map (where to look)

| Path | Role |
|------|------|
| `src/index.ts` | App assembly, CORS, route mounts |
| `src/bindings.ts` | Env typing + CORS/cookie helpers |
| `src/db/schema.ts` | Tables, indexes, relations |
| `src/db/db.ts` | `getDb(D1Database)` |
| `src/auth/session.ts` | JWT cookie helpers |
| `src/auth/password.ts` | PBKDF2 hash/verify |
| `src/middleware/auth.ts` | DB injection + auth gate |
| `src/routes/*.ts` | REST handlers |
| `src/validation/schemas.ts` | Zod schemas |
| `migrations/` | D1 SQL migrations |
| `wrangler.toml` | Worker + D1 + vars |

When in doubt, start from **`src/index.ts`** and follow **`src/routes/`** into **`src/db/schema.ts`** and **`src/validation/schemas.ts`**.
