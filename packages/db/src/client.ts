import { createRequire } from "node:module";
import { drizzle } from "drizzle-orm/postgres-js";
import type { PgDatabase } from "drizzle-orm/pg-core";
import postgres from "postgres";
import * as schema from "./schema";

export type Schema = typeof schema;
/** Driver-agnostic handle (postgres.js in production, PGlite in tests and in local mode). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Database = PgDatabase<any, Schema>;

declare global {
  // eslint-disable-next-line no-var
  var __aprendeDb: { db: Database; close: () => Promise<void> } | undefined;
}

export const isLocalUrl = (url: string) => url.startsWith("pglite:");

/**
 * Local mode: `DATABASE_URL=pglite:./data/local` runs on an embedded Postgres (PGlite + pgvector)
 * stored in that folder, with no server to install. One process only: fine for trying the app or
 * running E2E on a laptop, not for the web and the worker together.
 */
function openLocal(url: string) {
  const require = createRequire(import.meta.url);
  const { PGlite } = require("@electric-sql/pglite") as typeof import("@electric-sql/pglite");
  const { vector } = require("@electric-sql/pglite-pgvector") as typeof import("@electric-sql/pglite-pgvector");
  const { drizzle: drizzleLocal } = require("drizzle-orm/pglite") as typeof import("drizzle-orm/pglite");
  const dir = url.slice("pglite:".length);
  const client = new PGlite(dir === "memory" ? undefined : dir, { extensions: { vector } });
  return { db: drizzleLocal(client, { schema, casing: "snake_case" }) as unknown as Database, close: () => client.close() };
}

/** Singleton connection (survives Next.js dev hot reloads). */
export function getDb(url = process.env.DATABASE_URL): Database {
  if (!url) throw new Error("DATABASE_URL no está definida");
  if (!globalThis.__aprendeDb) {
    if (isLocalUrl(url)) globalThis.__aprendeDb = openLocal(url);
    else {
      const sql = postgres(url, { max: Number(process.env.DB_POOL_MAX ?? 10), idle_timeout: 30, prepare: true });
      globalThis.__aprendeDb = { db: drizzle(sql, { schema, casing: "snake_case" }), close: () => sql.end({ timeout: 5 }) };
    }
  }
  return globalThis.__aprendeDb.db;
}

export async function closeDb() {
  await globalThis.__aprendeDb?.close();
  globalThis.__aprendeDb = undefined;
}
