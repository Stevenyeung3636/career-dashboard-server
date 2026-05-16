import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { ZodError } from "zod";

import type { Env } from "../bindings.js";
import type { Variables } from "../middleware/auth.js";
import { companies, jobApplications } from "../db/schema.js";
import {
  jobApplicationCreateSchema,
  jobApplicationPatchSchema,
  jobApplicationsQuerySchema,
  jobInvariant,
} from "../validation/schemas.js";

function nowIso() {
  return new Date().toISOString();
}

async function assertCompanyOwned(db: Variables["db"], userId: number, companyId: string): Promise<boolean> {
  const rows = await db
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.userId, userId)))
    .limit(1);
  return rows.length > 0;
}

export const jobApplicationsRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

jobApplicationsRoutes.get("/", async (c) => {
  const userId = c.var.user!.id;
  const queryParsed = jobApplicationsQuerySchema.safeParse(c.req.query());
  if (!queryParsed.success) {
    return c.json({ error: "Validation failed", details: queryParsed.error.flatten() }, 400);
  }
  const query = queryParsed.data;

  const filter = query.status
    ? and(eq(jobApplications.userId, userId), eq(jobApplications.status, query.status))
    : eq(jobApplications.userId, userId);

  const rows = await c.var.db
    .select({
      id: jobApplications.id,
      userId: jobApplications.userId,
      companyId: jobApplications.companyId,
      companyName: jobApplications.companyName,
      jobTitle: jobApplications.jobTitle,
      status: jobApplications.status,
      applicationUrl: jobApplications.applicationUrl,
      interviewDate: jobApplications.interviewDate,
      interviewLocation: jobApplications.interviewLocation,
      interviewNotes: jobApplications.interviewNotes,
      dateAdded: jobApplications.dateAdded,
      createdAt: jobApplications.createdAt,
      updatedAt: jobApplications.updatedAt,
    })
    .from(jobApplications)
    .where(filter);

  return c.json({ jobApplications: rows });
});

jobApplicationsRoutes.post("/", async (c) => {
  const userId = c.var.user!.id;
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }
  const parsed = jobApplicationCreateSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.flatten() }, 400);
  }
  const body = parsed.data;

  const companyId = body.companyId ?? null;
  let companyName = body.companyName ?? null;

  if (companyId) {
    const ok = await assertCompanyOwned(c.var.db, userId, companyId);
    if (!ok) {
      return c.json({ error: "companyId does not belong to the current user" }, 400);
    }
    companyName = null;
  } else if (!companyName) {
    return c.json({ error: "Provide companyId or companyName" }, 400);
  }

  const t = nowIso();
  const inserted = await c.var.db
    .insert(jobApplications)
    .values({
      userId,
      companyId,
      companyName,
      jobTitle: body.jobTitle,
      status: body.status,
      applicationUrl: body.applicationUrl,
      interviewDate: body.interviewDate,
      interviewLocation: body.interviewLocation,
      interviewNotes: body.interviewNotes,
      dateAdded: body.dateAdded,
      createdAt: t,
      updatedAt: t,
    })
    .returning({
      id: jobApplications.id,
      userId: jobApplications.userId,
      companyId: jobApplications.companyId,
      companyName: jobApplications.companyName,
      jobTitle: jobApplications.jobTitle,
      status: jobApplications.status,
      applicationUrl: jobApplications.applicationUrl,
      interviewDate: jobApplications.interviewDate,
      interviewLocation: jobApplications.interviewLocation,
      interviewNotes: jobApplications.interviewNotes,
      dateAdded: jobApplications.dateAdded,
      createdAt: jobApplications.createdAt,
      updatedAt: jobApplications.updatedAt,
    });

  return c.json({ jobApplication: inserted[0]! }, 201);
});

jobApplicationsRoutes.patch("/:id", async (c) => {
  const userId = c.var.user!.id;
  const id = c.req.param("id");
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }
  const parsed = jobApplicationPatchSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.flatten() }, 400);
  }
  const body = parsed.data;

  const existingRows = await c.var.db
    .select()
    .from(jobApplications)
    .where(and(eq(jobApplications.id, id), eq(jobApplications.userId, userId)))
    .limit(1);
  const existing = existingRows[0];
  if (!existing) {
    return c.json({ error: "Job application not found" }, 404);
  }

  let companyId = existing.companyId;
  let companyName = existing.companyName;

  if (body.companyId !== undefined) {
    companyId = body.companyId;
  }

  if (body.companyId !== undefined && companyId !== null) {
    const ok = await assertCompanyOwned(c.var.db, userId, companyId);
    if (!ok) {
      return c.json({ error: "companyId does not belong to the current user" }, 400);
    }
    companyName = null;
  }

  const companyTextSwitchAllowed =
    body.companyName !== undefined && (body.companyId === undefined || body.companyId === null);

  if (companyTextSwitchAllowed) {
    companyName = body.companyName ?? null;
    companyId = null;
  }

  if (companyId) {
    companyName = null;
  }

  try {
    jobInvariant({ companyId, companyName });
  } catch (e) {
    if (e instanceof ZodError) {
      return c.json({ error: "Validation failed", details: e.flatten() }, 400);
    }
    throw e;
  }

  const merged = {
    jobTitle: body.jobTitle !== undefined ? body.jobTitle : existing.jobTitle,
    status: body.status !== undefined ? body.status : existing.status,
    dateAdded: body.dateAdded !== undefined ? body.dateAdded : existing.dateAdded,
  };

  const updated = await c.var.db
    .update(jobApplications)
    .set({
      updatedAt: nowIso(),
      jobTitle: merged.jobTitle,
      status: merged.status,
      applicationUrl: body.applicationUrl !== undefined ? body.applicationUrl : existing.applicationUrl,
      interviewDate: body.interviewDate !== undefined ? body.interviewDate : existing.interviewDate,
      interviewLocation: body.interviewLocation !== undefined ? body.interviewLocation : existing.interviewLocation,
      interviewNotes: body.interviewNotes !== undefined ? body.interviewNotes : existing.interviewNotes,
      dateAdded: merged.dateAdded,
      companyId,
      companyName,
    })
    .where(and(eq(jobApplications.id, id), eq(jobApplications.userId, userId)))
    .returning({
      id: jobApplications.id,
      userId: jobApplications.userId,
      companyId: jobApplications.companyId,
      companyName: jobApplications.companyName,
      jobTitle: jobApplications.jobTitle,
      status: jobApplications.status,
      applicationUrl: jobApplications.applicationUrl,
      interviewDate: jobApplications.interviewDate,
      interviewLocation: jobApplications.interviewLocation,
      interviewNotes: jobApplications.interviewNotes,
      dateAdded: jobApplications.dateAdded,
      createdAt: jobApplications.createdAt,
      updatedAt: jobApplications.updatedAt,
    });

  return c.json({ jobApplication: updated[0]! });
});

jobApplicationsRoutes.delete("/:id", async (c) => {
  const userId = c.var.user!.id;
  const id = c.req.param("id");
  const deleted = await c.var.db
    .delete(jobApplications)
    .where(and(eq(jobApplications.id, id), eq(jobApplications.userId, userId)))
    .returning({ id: jobApplications.id });
  if (deleted.length === 0) {
    return c.json({ error: "Job application not found" }, 404);
  }
  return c.body(null, 204);
});
