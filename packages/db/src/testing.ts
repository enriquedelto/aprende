/**
 * Database for tests, with all migrations applied. Same SQL as production.
 *
 * By default an in-memory PGlite (+ pgvector). With TEST_DATABASE_URL (a Postgres with pgvector and
 * rights to create databases) each call gets its own fresh database on that server, reached through
 * the production driver (postgres-js). Run the suite both ways: PGlite is lenient where the real
 * driver is not (a Date inside a raw sql`` fragment works on PGlite and fails on postgres-js).
 */
import { randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import { migrate as migratePg } from "drizzle-orm/postgres-js/migrator";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import * as schema from "./schema";

export type TestDatabase = PgliteDatabase<typeof schema>;

const migrationsFolder = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

export async function createTestDb(): Promise<{ db: TestDatabase; client: PGlite | null; close: () => Promise<void> }> {
  const server = process.env.TEST_DATABASE_URL;
  if (server) {
    const name = `aprende_test_${randomBytes(6).toString("hex")}`;
    const admin = postgres(server, { max: 1, onnotice: () => undefined });
    await admin.unsafe(`CREATE DATABASE ${name}`);
    const url = new URL(server);
    url.pathname = `/${name}`;
    const sql = postgres(url.toString(), { max: 4, onnotice: () => undefined });
    const db = drizzlePg(sql, { schema, casing: "snake_case" });
    await migratePg(db, { migrationsFolder });
    return {
      // Same query API; typed as the PGlite variant so existing tests compile unchanged.
      db: db as unknown as TestDatabase,
      client: null,
      close: async () => {
        await sql.end({ timeout: 5 });
        await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
        await admin.end({ timeout: 5 });
      },
    };
  }
  const client = new PGlite({ extensions: { vector } });
  const db = drizzle(client, { schema, casing: "snake_case" });
  await migrate(db, { migrationsFolder });
  return { db, client, close: () => client.close() };
}
