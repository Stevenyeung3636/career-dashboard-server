import { eq } from "drizzle-orm";
import { deleteCookie, setCookie } from "hono/cookie";
import type { Context } from "hono";
import { Hono } from "hono";
import type { ZodError } from "zod";

import {
  COOKIE_NAME,
  clearSessionCookieOptions,
  createSessionToken,
  sessionCookieOptions,
} from "../auth/session.js";
import type { Env } from "../bindings.js";
import type { Variables } from "../middleware/auth.js";
import { users } from "../db/schema.js";
import { loginBodySchema, registerBodySchema } from "../validation/schemas.js";

export const authRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

function assertSessionSecret(env: Env) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
    return false;
  }
  return true;
}

function invalidJsonResponse(c: Context) {
  return c.json(
    {
      error: "Invalid JSON",
      hint: 'Set header Content-Type: application/json and body JSON.stringify({ email, password }) — not FormData or URL-encoded.',
      contentType: c.req.header("content-type") ?? null,
    },
    400,
  );
}

function bodyFieldNames(raw: unknown): string[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  return Object.keys(raw as Record<string, unknown>);
}

function validationFailedResponse(c: Context, err: ZodError, raw: unknown) {
  return c.json(
    {
      error: "Validation failed",
      details: err.flatten(),
      receivedFieldNames: bodyFieldNames(raw),
    },
    400,
  );
}

authRoutes.post("/register", async (c) => {
  if (!assertSessionSecret(c.env)) {
    return c.json({ error: "Server misconfiguration: SESSION_SECRET" }, 500);
  }

  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return invalidJsonResponse(c);
  }
  const parsed = registerBodySchema.safeParse(raw);
  if (!parsed.success) {
    return validationFailedResponse(c, parsed.error, raw);
  }

  const body = parsed.data;
  const existing = await c.var.db.select().from(users).where(eq(users.email, body.email)).limit(1);
  if (existing.length > 0) {
    return c.json({ error: "Email already registered" }, 409);
  }

  const inserted = await c.var.db
    .insert(users)
    .values({
      email: body.email,
      pass: body.password,
      displayName: body.displayName ?? null,
    })
    .returning({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      createdAt: users.createdAt,
    });

  const user = inserted[0]!;
  const token = await createSessionToken(c.env, user.id);
  setCookie(c, COOKIE_NAME, token, sessionCookieOptions(c.env));

  return c.json({ user, token }, 201);
});

authRoutes.post("/login", async (c) => {
  if (!assertSessionSecret(c.env)) {
    return c.json({ error: "Server misconfiguration: SESSION_SECRET" }, 500);
  }

  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return invalidJsonResponse(c);
  }
  const parsed = loginBodySchema.safeParse(raw);
  if (!parsed.success) {
    return validationFailedResponse(c, parsed.error, raw);
  }

  const body = parsed.data;
  const rows = await c.var.db.select().from(users).where(eq(users.email, body.email)).limit(1);
  const row = rows[0];
  if (!row) {
    return c.json({ error: "Invalid email or password" }, 401);
  }

  if (body.password !== row.pass) {
    return c.json({ error: "Invalid email or password" }, 401);
  }

  const token = await createSessionToken(c.env, row.id);
  setCookie(c, COOKIE_NAME, token, sessionCookieOptions(c.env));

  return c.json({
    token,
    user: {
      id: row.id,
      email: row.email,
      displayName: row.displayName,
      createdAt: row.createdAt,
    },
  });
});

authRoutes.post("/logout", async (c) => {
  deleteCookie(c, COOKIE_NAME, clearSessionCookieOptions(c.env));
  return c.body(null, 204);
});
