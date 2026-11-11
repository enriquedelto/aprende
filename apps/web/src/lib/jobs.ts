import "server-only";
import { PgBoss } from "pg-boss";
import type { JobName, JobPayloads } from "@aprende/core";

declare global {
  // eslint-disable-next-line no-var
  var __aprendeBoss: Promise<PgBoss> | undefined;
}

/** Send-only pg-boss client: the worker owns schema, schedules and supervision. */
function boss() {
  globalThis.__aprendeBoss ??= (async () => {
    const b = new PgBoss({ connectionString: process.env.DATABASE_URL!, schema: "pgboss", supervise: false, schedule: false, migrate: false, application_name: "aprende-web" } as ConstructorParameters<typeof PgBoss>[0]);
    b.on("error", (e: Error) => console.error(JSON.stringify({ svc: "web", msg: "pg-boss", error: e.message })));
    await b.start();
    return b;
  })();
  return globalThis.__aprendeBoss;
}

export async function enqueue<N extends JobName>(name: N, data: JobPayloads[N], opts: { singletonKey?: string; startAfter?: number } = {}) {
  // Local mode has no queue: the worker is not running and content is generated on demand.
  if (process.env.DATABASE_URL?.startsWith("pglite:")) return null;
  try {
    return await (await boss()).send(name, data as object, opts as never);
  } catch (e) {
    // Jobs are best-effort from the web: never fail a user request because the queue is down.
    console.error(JSON.stringify({ svc: "web", msg: "enqueue failed", job: name, error: e instanceof Error ? e.message : String(e) }));
    return null;
  }
}
