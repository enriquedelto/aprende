/** Job names, payloads and schedules. The worker wires them; the logic lives in this package. */
import { AiError, budgetStatus } from "@aprende/ai";
import { and, eq, gte, jobRuns, subjects } from "@aprende/db";
import { gradeAllPending } from "./assess";
import { conceptsNeedingContent, generateConceptContent, type SourceLookup } from "./content";
import { getSetting, nowOf, type Ctx } from "./context";

export const JOBS = {
  generateConcept: "content.concept",
  generateNightly: "content.nightly",
  gradePending: "grade.pending",
  ingestSource: "source.ingest",
  optimizeFsrs: "fsrs.optimize",
  reminders: "reminders.tick",
  weeklySummary: "summary.weekly",
  backupCheck: "backup.check",
} as const;
export type JobName = (typeof JOBS)[keyof typeof JOBS];

export interface JobPayloads {
  "content.concept": { conceptId: string };
  "content.nightly": Record<string, never>;
  "grade.pending": Record<string, never>;
  "source.ingest": { sourceId: string };
  "fsrs.optimize": Record<string, never>;
  "reminders.tick": Record<string, never>;
  "summary.weekly": Record<string, never>;
  "backup.check": Record<string, never>;
}

/**
 * Europe/Madrid. Generation runs at night, when Claude Code is not competing for the subscription.
 * Three tries: a subscription limit hit at 03:30 (e.g. after a long evening of Claude Code) has
 * usually reset two hours later. The allowance is per night, not per try.
 */
export const SCHEDULES: { name: JobName; cron: string }[] = [
  { name: JOBS.generateNightly, cron: "30 3,5,7 * * *" },
  { name: JOBS.gradePending, cron: "*/10 * * * *" },
  { name: JOBS.optimizeFsrs, cron: "0 5 1 * *" },
  { name: JOBS.reminders, cron: "*/15 * * * *" },
  { name: JOBS.weeklySummary, cron: "0 20 * * 0" },
  { name: JOBS.backupCheck, cron: "0 6 * * *" },
];

/** A limit on the subscription lasts hours: stop and let the next run pick up, never retry in a loop. */
export const isAiPause = (e: unknown) => e instanceof AiError && (e.code === "rate_limit" || e.code === "quota" || e.code === "auth");

export async function logJob(c: Ctx, job: string, status: "ok" | "error" | "deferred", startedAt: Date, detail: Record<string, unknown> = {}) {
  await c.db.insert(jobRuns).values({ job, status, startedAt, durationMs: Date.now() - startedAt.getTime(), detail });
}

/**
 * Nightly batch: fill in content for the concepts nearest in each active curriculum, up to the
 * nightly allowance and never past the daily AI budget.
 */
export async function runNightlyGeneration(c: Ctx, lookup?: SourceLookup) {
  const started = new Date();
  // What earlier tries of the same night already generated counts against the allowance.
  const earlier = await c.db
    .select({ detail: jobRuns.detail })
    .from(jobRuns)
    .where(and(eq(jobRuns.job, JOBS.generateNightly), gte(jobRuns.startedAt, new Date(started.getTime() - 12 * 3_600_000))));
  const already = earlier.reduce((n, r) => n + (Number((r.detail as { generated?: number } | null)?.generated) || 0), 0);
  const allowance = (await getSetting(c.db, "ai.nightlyConcepts")) - already;
  const active = await c.db.select().from(subjects).where(eq(subjects.status, "active"));
  const done: string[] = [];
  let deferred = false;
  outer: for (const s of active) {
    for (const conceptId of await conceptsNeedingContent(c.db, s.id)) {
      if (done.length >= allowance) break outer;
      if (c.provider?.backend !== "mock" && (await budgetStatus(c.db, nowOf(c))).remaining < 5) {
        deferred = true;
        break outer;
      }
      try {
        const r = await generateConceptContent(c, conceptId, { lookup });
        if (!r.skipped) done.push(conceptId);
      } catch (e) {
        if (isAiPause(e)) {
          deferred = true;
          break outer;
        }
        throw e;
      }
    }
  }
  await logJob(c, JOBS.generateNightly, deferred ? "deferred" : "ok", started, { generated: done.length });
  return { generated: done, deferred };
}

export async function runGradePending(c: Ctx) {
  const started = new Date();
  const r = await gradeAllPending(c);
  if (r.graded || r.stopped) await logJob(c, JOBS.gradePending, r.stopped ? "deferred" : "ok", started, r);
  return r;
}
