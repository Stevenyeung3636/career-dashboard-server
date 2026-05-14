import { eq } from "drizzle-orm";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";

import { COOKIE_NAME, verifySessionToken } from "../auth/session.js";
import type { Env } from "../bindings.js";
import { getDb } from "../db/db.js";
import type { AppDb } from "../db/db.js";
import { users } from "../db/schema.js";

export type AuthedUser = {
  id: number;
  email: string;
  displayName: string | null;
  createdAt: string;
};

export type Variables = {
  db: AppDb;
  user?: AuthedUser;
};

export const injectDb = createMiddleware<{ Bindings: Env; Variables: Variables }>(async (c, next) => {
  c.set("db", getDb(c.env.DB));
  await next();
});

/** Cookie (same-site / non-blocked) or `Authorization: Bearer` when third-party cookies are blocked (e.g. Chrome). */
function sessionTokenFromRequest(c: Context): string | undefined {
  const auth = c.req.header("Authorization");
  if (auth?.startsWith("Bearer ")) {
    const t = auth.slice("Bearer ".length).trim();
    if (t) return t;
  }
  return getCookie(c, COOKIE_NAME);
}

export const requireAuth = createMiddleware<{ Bindings: Env; Variables: Variables }>(async (c, next) => {
  const token = sessionTokenFromRequest(c);
  if (!token) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  let sub: string;
  try {
    sub = await verifySessionToken(c.env, token);
  } catch {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const userId = Number(sub);
  if (!Number.isInteger(userId) || userId < 1) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const rows = await c.var.db.select().from(users).where(eq(users.id, userId)).limit(1);
  const row = rows[0];
  if (!row) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  c.set("user", {
    id: row.id,
    email: row.email,
    displayName: row.displayName ?? null,
    createdAt: row.createdAt,
  });

  await next();
});
