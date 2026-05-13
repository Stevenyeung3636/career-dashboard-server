import { drizzle } from "drizzle-orm/d1";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import * as schema from "./schema.js";

export type AppDb = DrizzleD1Database<typeof schema>;

export function getDb(d1: D1Database): AppDb {
  return drizzle(d1, { schema });
}
