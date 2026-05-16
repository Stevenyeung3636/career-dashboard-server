import { z } from "zod";

import { applicationStatuses } from "../db/schema.js";

const emailSchema = z.string().trim().toLowerCase().email();
const passwordSchema = z.string().min(8, "Password must be at least 8 characters");

const optionalUrl = z
  .union([z.literal(""), z.string().url(), z.null()])
  .optional()
  .transform((v) => {
    if (v === undefined || v === "") return undefined;
    if (v === null) return null;
    return v;
  });

export const registerBodySchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(200).optional(),
});

/** Accepts `{ email, password }` or `{ username, password }` (username treated as login id email). Ignores stray keys. */
export const loginBodySchema = z.preprocess(
  (data: unknown) => {
    if (!data || typeof data !== "object" || Array.isArray(data)) return data;
    const o = data as Record<string, unknown>;
    const fromEmail =
      typeof o.email === "string" && o.email.trim().length > 0 ? o.email.trim() : undefined;
    const fromUsername =
      typeof o.username === "string" && o.username.trim().length > 0 ? o.username.trim() : undefined;
    return {
      email: fromEmail ?? fromUsername ?? "",
      password: o.password,
    };
  },
  z.object({
    email: emailSchema,
    password: z.string().min(1),
  }),
);

export const companyCreateSchema = z.object({
  name: z.string().trim().min(1).max(300),
  careersUrl: optionalUrl,
});

export const companyPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(300).optional(),
    careersUrl: optionalUrl,
  })
  .refine((o) => o.name !== undefined || o.careersUrl !== undefined, {
    message: "At least one field is required",
  });

const jobStatusSchema = z.enum(applicationStatuses);

/** YYYY-MM-DD or YYYY-MM-DDTHH:mm (optional :ss) */
const interviewDateSchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/,
    "interviewDate must be YYYY-MM-DD or YYYY-MM-DDTHH:mm",
  )
  .nullable()
  .optional();

export const jobApplicationCreateSchema = z.object({
  companyId: z.string().uuid().nullable().optional(),
  companyName: z.string().trim().min(1).max(300).nullable().optional(),
  jobTitle: z.string().trim().min(1).max(500),
  status: jobStatusSchema,
  applicationUrl: optionalUrl,
  interviewDate: interviewDateSchema,
  interviewLocation: z.string().trim().min(1).max(300).nullable().optional(),
  interviewNotes: z.string().trim().min(1).max(300).nullable().optional(),
  dateAdded: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateAdded must be YYYY-MM-DD"),
});

export const jobApplicationPatchSchema = z
  .object({
    companyId: z.string().uuid().nullable().optional(),
    companyName: z.string().trim().min(1).max(300).nullable().optional(),
    jobTitle: z.string().trim().min(1).max(500).optional(),
    status: jobStatusSchema.optional(),
    applicationUrl: optionalUrl.optional(),
    interviewDate: interviewDateSchema,
    interviewLocation: z.string().trim().min(1).max(300).nullable().optional(),
    interviewNotes: z.string().trim().min(1).max(300).nullable().optional(),
    dateAdded: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "dateAdded must be YYYY-MM-DD")
      .optional(),
  })
  .refine((o) => Object.keys(o).length > 0, { message: "At least one field is required" });

export const jobApplicationsQuerySchema = z.object({
  status: jobStatusSchema.optional(),
});

export function jobInvariant(
  row: {
    companyId: string | null;
    companyName: string | null;
  },
  message = "Either companyId or companyName must be set",
): void {
  if (row.companyId) return;
  if (row.companyName && row.companyName.trim().length > 0) return;
  throw new z.ZodError([
    {
      code: z.ZodIssueCode.custom,
      path: [],
      message,
    },
  ]);
}
