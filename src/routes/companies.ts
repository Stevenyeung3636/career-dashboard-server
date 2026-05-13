import { and, eq } from "drizzle-orm";
import { Hono } from "hono";

import type { Env } from "../bindings.js";
import type { Variables } from "../middleware/auth.js";
import { companies } from "../db/schema.js";
import { companyCreateSchema, companyPatchSchema } from "../validation/schemas.js";

function nowIso() {
  return new Date().toISOString();
}

export const companiesRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

companiesRoutes.get("/", async (c) => {
  const userId = c.var.user!.id;
  const rows = await c.var.db
    .select({
      id: companies.id,
      userId: companies.userId,
      name: companies.name,
      careersUrl: companies.careersUrl,
      createdAt: companies.createdAt,
      updatedAt: companies.updatedAt,
    })
    .from(companies)
    .where(eq(companies.userId, userId));
  return c.json({ companies: rows });
});

companiesRoutes.post("/", async (c) => {
  const userId = c.var.user!.id;
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }
  const parsed = companyCreateSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.flatten() }, 400);
  }
  const body = parsed.data;
  const t = nowIso();
  const inserted = await c.var.db
    .insert(companies)
    .values({
      userId,
      name: body.name,
      careersUrl: body.careersUrl,
      createdAt: t,
      updatedAt: t,
    })
    .returning({
      id: companies.id,
      userId: companies.userId,
      name: companies.name,
      careersUrl: companies.careersUrl,
      createdAt: companies.createdAt,
      updatedAt: companies.updatedAt,
    });
  return c.json({ company: inserted[0]! }, 201);
});

companiesRoutes.patch("/:id", async (c) => {
  const userId = c.var.user!.id;
  const id = c.req.param("id");
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }
  const parsed = companyPatchSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.flatten() }, 400);
  }
  const body = parsed.data;
  const update: { name?: string; careersUrl?: string | null; updatedAt: string } = {
    updatedAt: nowIso(),
  };
  if (body.name !== undefined) update.name = body.name;
  if (body.careersUrl !== undefined) update.careersUrl = body.careersUrl;

  const updated = await c.var.db
    .update(companies)
    .set(update)
    .where(and(eq(companies.id, id), eq(companies.userId, userId)))
    .returning({
      id: companies.id,
      userId: companies.userId,
      name: companies.name,
      careersUrl: companies.careersUrl,
      createdAt: companies.createdAt,
      updatedAt: companies.updatedAt,
    });
  const row = updated[0];
  if (!row) {
    return c.json({ error: "Company not found" }, 404);
  }
  return c.json({ company: row });
});

companiesRoutes.delete("/:id", async (c) => {
  const userId = c.var.user!.id;
  const id = c.req.param("id");
  const deleted = await c.var.db
    .delete(companies)
    .where(and(eq(companies.id, id), eq(companies.userId, userId)))
    .returning({ id: companies.id });
  if (deleted.length === 0) {
    return c.json({ error: "Company not found" }, 404);
  }
  return c.body(null, 204);
});
