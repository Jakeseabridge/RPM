// Supabase replacement for Frank's Cloudflare bindings (env.DB / env.BUCKET).
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema.ts";
import { pgForDrizzle } from "../../runtime/pg.ts";
import { d1 } from "../../runtime/d1.ts";
import { r2 } from "../../runtime/r2.ts";

let db: ReturnType<typeof drizzle<typeof schema>> | null = null;

export async function getDb() {
  db ??= drizzle(pgForDrizzle(), { schema });
  return db;
}

export async function getD1() {
  return d1;
}

export async function getR2() {
  return r2;
}
