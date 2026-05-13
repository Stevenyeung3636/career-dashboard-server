import { SignJWT, jwtVerify } from "jose";

import type { Env } from "../bindings.js";
import { cookieSecure, sessionMaxAgeMs } from "../bindings.js";

export const COOKIE_NAME = "career_session";

const encoder = new TextEncoder();

function signingKey(secret: string) {
  return encoder.encode(secret);
}

export async function createSessionToken(env: Env, userId: number): Promise<string> {
  const maxAge = sessionMaxAgeMs(env);
  const exp = new Date(Date.now() + maxAge);
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(signingKey(env.SESSION_SECRET));
}

export async function verifySessionToken(env: Env, token: string): Promise<string> {
  const { payload } = await jwtVerify(token, signingKey(env.SESSION_SECRET), { algorithms: ["HS256"] });
  if (!payload.sub) throw new Error("Invalid session");
  return payload.sub;
}

export function sessionCookieOptions(env: Env) {
  return {
    httpOnly: true,
    secure: cookieSecure(env),
    sameSite: "Lax" as const,
    maxAge: Math.floor(sessionMaxAgeMs(env) / 1000),
    path: "/" as const,
  };
}

export function clearSessionCookieOptions(env: Env) {
  return {
    httpOnly: true,
    secure: cookieSecure(env),
    sameSite: "Lax" as const,
    maxAge: 0,
    path: "/" as const,
  };
}
