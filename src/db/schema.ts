import { relations } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const applicationStatuses = [
  "Saved",
  "Applied",
  "Interviewing",
  "Offer",
  "Rejected",
] as const;
export type ApplicationStatus = (typeof applicationStatuses)[number];

/**
 * Manual D1 inserts (examples):
 *
 * INSERT INTO users (email, pass) VALUES ('you@example.com', 'secret');
 *
 * Omit `id`: AUTOINCREMENT. Column `pass` stores the login password verbatim (plaintext).
 *
 * ⚠️ `pass` must not be deployed for real users on the public Internet.
 */
export const users = sqliteTable("users", {
  id: integer("id", { mode: "number" }).primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
  pass: text("pass").notNull(),
  displayName: text("display_name"),
  createdAt: text("created_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
});

export const companies = sqliteTable(
  "companies",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: integer("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    careersUrl: text("careers_url"),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    updatedAt: text("updated_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (t) => [
    index("companies_user_id_idx").on(t.userId),
  ],
);

export const jobApplications = sqliteTable(
  "job_applications",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: integer("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    companyId: text("company_id").references(() => companies.id, {
      onDelete: "set null",
    }),
    companyName: text("company_name"),
    jobTitle: text("job_title").notNull(),
    status: text("status").notNull(),
    applicationUrl: text("application_url"),
    interviewDate: text("interview_date"),
    interviewLocation: text("interview_location"),
    interviewNotes: text("interview_notes"),
    dateAdded: text("date_added").notNull(),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    updatedAt: text("updated_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (t) => [
    index("job_applications_user_id_idx").on(t.userId),
    index("job_applications_user_id_status_idx").on(t.userId, t.status),
    index("job_applications_company_id_idx").on(t.companyId),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  companies: many(companies),
  jobApplications: many(jobApplications),
}));

export const companiesRelations = relations(companies, ({ one, many }) => ({
  user: one(users, {
    fields: [companies.userId],
    references: [users.id],
  }),
  jobApplications: many(jobApplications),
}));

export const jobApplicationsRelations = relations(jobApplications, ({ one }) => ({
  user: one(users, {
    fields: [jobApplications.userId],
    references: [users.id],
  }),
  company: one(companies, {
    fields: [jobApplications.companyId],
    references: [companies.id],
  }),
}));
