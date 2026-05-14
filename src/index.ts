import { cors } from "hono/cors";
import { Hono } from "hono";

import type { Env } from "./bindings.js";
import { parseCorsOrigins } from "./bindings.js";
import { injectDb, requireAuth, type Variables } from "./middleware/auth.js";
import { authRoutes } from "./routes/auth.js";
import { companiesRoutes } from "./routes/companies.js";
import { jobApplicationsRoutes } from "./routes/jobApplications.js";

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

app.use("*", injectDb);

app.use(
  "*",
  cors({
    origin: (origin, c) => {
      const allowed = parseCorsOrigins(c.env);
      if (!origin) return allowed[0];
      return allowed.includes(origin) ? origin : undefined;
    },
    credentials: true,
    allowHeaders: ["Content-Type", "Authorization"],
  }),
);

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "Internal server error" }, 500);
});

app.get("/health", (c) => c.json({ ok: true }));

app.route("/auth", authRoutes);

const meApp = new Hono<{ Bindings: Env; Variables: Variables }>();
meApp.use("*", requireAuth);
meApp.get("/", (c) => c.json({ user: c.var.user }));
app.route("/me", meApp);

const companiesApp = new Hono<{ Bindings: Env; Variables: Variables }>();
companiesApp.use("*", requireAuth);
companiesApp.route("/", companiesRoutes);
app.route("/companies", companiesApp);

const jobApp = new Hono<{ Bindings: Env; Variables: Variables }>();
jobApp.use("*", requireAuth);
jobApp.route("/", jobApplicationsRoutes);
app.route("/job-applications", jobApp);

export default app;
