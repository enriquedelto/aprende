/** Job handlers. Thin: each one calls a use case, deals with AI limits and reports what happened. */
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import type { PgBoss } from "pg-boss";
import * as webpush from "web-push";
import { createProvider, type AiProvider } from "@aprende/ai";
import { dueReminder, generateConceptContent, isAiPause, JOBS, listPushSubscriptions, logJob, removePushSubscription, runGradePending, runNightlyGeneration, weeklySummaryMessage, type Ctx, type JobName, type JobPayloads, type PushMessage, type SourceLookup } from "@aprende/core";
import { and, backups, concepts, eq, sources, sql, type Database } from "@aprende/db";
import { embedItems, ingestSource, localEmbedder, makeLookup } from "@aprende/ingest";
import { log } from "./log";
import { optimizeFsrs } from "./optimize";

export interface HandlerCtx {
  db: Database;
  boss: PgBoss;
  signal: AbortSignal;
}

let provider: AiProvider | null = null;
const ctxOf = (h: HandlerCtx): Ctx => ({ db: h.db, provider: (provider ??= createProvider()), signal: h.signal });

/** Passages from the learner's sources. The embedding model is only loaded for subjects that have any. */
function lookupFor(db: Database): SourceLookup {
  const real = makeLookup(db, localEmbedder());
  return async (subjectId, query) => {
    const [has] = await db.select({ n: sql<number>`count(*)::int` }).from(sources).where(and(eq(sources.subjectId, subjectId), eq(sources.status, "ready")));
    return has?.n ? real(subjectId, query) : [];
  };
}

type SendPush = (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string, options: { TTL: number }) => Promise<unknown>;

/** Send a message to every stored subscription. `send` is injectable so tests can inspect the request. */
export async function sendPush(db: Database, message: PushMessage | null, send: SendPush = webpush.sendNotification) {
  if (!message) return { sent: 0 };
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return { sent: 0, skipped: "sin claves VAPID" };
  webpush.setVapidDetails(VAPID_SUBJECT ?? "mailto:admin@example.com", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  let sent = 0;
  for (const sub of await listPushSubscriptions(db)) {
    try {
      await send({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(message), { TTL: 6 * 3600 });
      sent += 1;
    } catch (e) {
      // 404/410: the browser dropped the subscription; forget it.
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await removePushSubscription(db, sub.endpoint);
      else log.warn("push fallido", { status });
    }
  }
  return { sent };
}

type Handler<N extends JobName> = (data: JobPayloads[N], h: HandlerCtx) => Promise<unknown>;

export const handlers: { [N in JobName]: Handler<N> } = {
  [JOBS.generateConcept]: async ({ conceptId }, h) => {
    const c = ctxOf(h);
    const started = new Date();
    try {
      const r = await generateConceptContent(c, conceptId, { lookup: lookupFor(h.db) });
      await logJob(c, JOBS.generateConcept, "ok", started, { conceptId, ...r.items, lesson: r.lesson, skipped: r.skipped });
      return r.items;
    } catch (e) {
      // A subscription limit lasts hours: record it and let the nightly batch pick the concept up.
      if (isAiPause(e)) {
        await logJob(c, JOBS.generateConcept, "deferred", started, { conceptId });
        return { deferred: true };
      }
      await logJob(c, JOBS.generateConcept, "error", started, { conceptId });
      throw e;
    }
  },

  [JOBS.generateNightly]: async (_d, h) => runNightlyGeneration(ctxOf(h), lookupFor(h.db)),

  [JOBS.gradePending]: async (_d, h) => runGradePending(ctxOf(h)),

  [JOBS.ingestSource]: async ({ sourceId }, h) => {
    const c = ctxOf(h);
    const started = new Date();
    const embedder = localEmbedder();
    const r = await ingestSource(c, sourceId, embedder);
    const [s] = await h.db.select({ subjectId: sources.subjectId }).from(sources).where(eq(sources.id, sourceId)).limit(1);
    if (s?.subjectId) await embedItems(h.db, embedder, s.subjectId).catch(() => 0);
    await logJob(c, JOBS.ingestSource, "error" in r ? "error" : "ok", started, { sourceId, chunks: r.chunks });
    return r;
  },

  [JOBS.optimizeFsrs]: async (_d, h) => {
    const c = ctxOf(h);
    const started = new Date();
    const r = await optimizeFsrs(c);
    await logJob(c, JOBS.optimizeFsrs, "ok", started, r);
    return r;
  },

  [JOBS.reminders]: async (_d, h) => sendPush(h.db, await dueReminder(ctxOf(h))),

  [JOBS.weeklySummary]: async (_d, h) => sendPush(h.db, await weeklySummaryMessage(ctxOf(h))),

  /** Notes the newest dump the backup container left, so Ajustes can show that copies exist. */
  [JOBS.backupCheck]: async (_d, h) => {
    const dir = process.env.BACKUP_DIR;
    if (!dir) return { checked: false };
    const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".dump") && f.startsWith("aprende-")).sort();
    const latest = files.at(-1);
    if (!latest) return { checked: true, latest: null };
    const [known] = await h.db.select().from(backups).where(eq(backups.file, latest)).limit(1);
    if (!known) await h.db.insert(backups).values({ file: latest, sizeBytes: (await stat(join(dir, latest))).size });
    return { checked: true, latest };
  },
};

/** Concepts nearest in a curriculum, for the web to enqueue after creating a subject. */
export async function conceptExists(db: Database, conceptId: string) {
  const [c] = await db.select({ id: concepts.id }).from(concepts).where(eq(concepts.id, conceptId)).limit(1);
  return Boolean(c);
}
