export type Env = {
  DB: D1Database;
  SESSION_SECRET: string;
  ENVIRONMENT?: string;
  CORS_ORIGINS?: string;
  SESSION_MAX_AGE_MS?: string;
  COOKIE_SECURE?: string;
  /** "lax" | "none" | "strict". Cross-origin SPA+API needs "none" (with Secure). */
  SESSION_SAME_SITE?: string;
};

export function parseCorsOrigins(env: Env): string[] {
  return (env.CORS_ORIGINS ?? "http://localhost:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function sessionMaxAgeMs(env: Env): number {
  const raw = env.SESSION_MAX_AGE_MS;
  if (raw === undefined || raw === "") return 7 * 24 * 60 * 60 * 1000;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 7 * 24 * 60 * 60 * 1000;
  return n;
}

export function cookieSecure(env: Env): boolean {
  if (env.COOKIE_SECURE === "true") return true;
  if (env.COOKIE_SECURE === "false") return false;
  return env.ENVIRONMENT === "production";
}

/** Lax cookies are not sent on cross-site fetch/XHR; SPA on another origin needs None + Secure. */
export function sessionSameSite(env: Env): "lax" | "none" | "strict" {
  const raw = env.SESSION_SAME_SITE?.trim().toLowerCase();
  if (raw === "lax" || raw === "none" || raw === "strict") return raw;
  if (cookieSecure(env) && env.ENVIRONMENT === "production") return "none";
  return "lax";
}
