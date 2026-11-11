/**
 * Aprende worker: pg-boss queues and schedules (Europe/Madrid). The logic lives in the packages;
 * here jobs are only wired, supervised and logged.
 */
import { PgBoss } from "pg-boss";
import { JOBS, SCHEDULES, type JobName, type JobPayloads } from "@aprende/core";
import { closeDb, getDb } from "@aprende/db";
import { handlers, type HandlerCtx } from "./handlers";
import { log } from "./log";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL no está definida");

const boss = new PgBoss({ connectionString: url, schema: "pgboss", application_name: "aprende-worker" } as ConstructorParameters<typeof PgBoss>[0]);
boss.on("error", (e: Error) => log.error("pg-boss", { error: e.message }));

/** Anything that calls the model or loads the embedding model runs one at a time and may take long. */
const HEAVY = new Set<JobName>([JOBS.generateConcept, JOBS.generateNightly, JOBS.gradePending, JOBS.ingestSource, JOBS.optimizeFsrs]);

/** Short error for logs: the root cause, without SQL text or parameters. */
function errorSummary(e: unknown): string {
  const root = (e as { cause?: unknown })?.cause ?? e;
  const msg = root instanceof Error ? root.message : String(root);
  return msg.startsWith("Failed query:") ? "Fallo de SQL" : msg.slice(0, 300);
}

async function main() {
  const db = getDb(url);
  await boss.start();
  for (const name of Object.values(JOBS)) {
    // AI jobs are not retried by the queue: a limit lasts hours and the next scheduled run resumes the work.
    await boss.createQueue(name, { retryLimit: HEAVY.has(name) ? 0 : 2, retryDelay: 30, retryBackoff: true, expireInSeconds: HEAVY.has(name) ? 2 * 3600 : 10 * 60 } as Parameters<typeof boss.createQueue>[1]);
  }
  for (const s of SCHEDULES) await boss.schedule(s.name, s.cron, {}, { tz: "Europe/Madrid" });

  for (const name of Object.values(JOBS)) {
    const handler = handlers[name] as (data: JobPayloads[typeof name], h: HandlerCtx) => Promise<unknown>;
    await boss.work<JobPayloads[typeof name]>(name, { localConcurrency: HEAVY.has(name) ? 1 : 2 } as never, async (jobs) => {
      for (const job of jobs) {
        const start = Date.now();
        try {
          const out = await handler(job.data, { db, boss, signal: job.signal });
          log.info("job ok", { job: name, id: job.id, ms: Date.now() - start, out: summarize(out) });
        } catch (e) {
          log.error("job failed", { job: name, id: job.id, ms: Date.now() - start, error: errorSummary(e) });
          throw e;
        }
      }
    });
  }
  log.info("worker listo", { queues: Object.values(JOBS).length, schedules: SCHEDULES.length, ai: process.env.AI_BACKEND ?? "subscription" });
}

function summarize(out: unknown) {
  if (out == null || typeof out !== "object") return out;
  if (Array.isArray(out)) return { count: out.length };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => typeof v !== "object").slice(0, 8));
}

async function shutdown(signal: string) {
  log.info("parando", { signal });
  await boss.stop({ graceful: true, timeout: 30_000 } as never);
  await closeDb();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

main().catch((e) => {
  log.error("arranque fallido", { error: e instanceof Error ? e.stack : String(e) });
  process.exit(1);
});
