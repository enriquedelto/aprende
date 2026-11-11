/**
 * Study reminders (E20) and the data the FSRS optimizer needs. This package decides what to say
 * and when; the worker owns the delivery (web push) and the native optimizer.
 */
import { and, asc, attempts, eq, fsrsParams, inArray, pushSubscriptions, reminders, reviewLogs, sql, studyPlans, subjects, type Database } from "@aprende/db";
import { FSRS_MODEL_VERSION } from "@aprende/learning";
import { clearSchedulerCache, getSetting, nowOf, type Ctx } from "./context";
import { weeklySummary } from "./insights";
import { sessionPreview } from "./session";

export async function savePushSubscription(db: Database, sub: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent?: string | null) {
  await db.insert(pushSubscriptions).values({ endpoint: sub.endpoint, keys: sub.keys, userAgent: userAgent ?? null }).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { keys: sub.keys } });
}

export async function removePushSubscription(db: Database, endpoint: string) {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}

export const listPushSubscriptions = (db: Database) => db.select().from(pushSubscriptions);

export async function getReminder(db: Database) {
  const [r] = await db.select().from(reminders).where(eq(reminders.kind, "study")).limit(1);
  return r ?? null;
}

export async function setReminder(db: Database, input: { time: string; weekdays: number[]; enabled: boolean }) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new Error("Hora no válida");
  const current = await getReminder(db);
  if (current) await db.update(reminders).set(input).where(eq(reminders.id, current.id));
  else await db.insert(reminders).values({ kind: "study", ...input });
}

/** Wall-clock parts in the configured timezone, without pulling in a date library. */
export function localParts(now: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, hour12: false, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(now).map((p) => [p.type, p.value]));
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday!);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: (Number(parts.hour) % 24) * 60 + Number(parts.minute), weekday };
}

export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/**
 * The reminder to send now, if any: once per day, at or after the chosen time, on the chosen days,
 * and only when there is actually something to study. It restates the plan the learner made.
 */
export async function dueReminder(c: Ctx): Promise<PushMessage | null> {
  const r = await getReminder(c.db);
  if (!r?.enabled) return null;
  const tz = await getSetting(c.db, "app.timezone");
  const now = nowOf(c);
  const local = localParts(now, tz);
  const [h, m] = r.time.split(":").map(Number) as [number, number];
  if (local.minutes < h * 60 + m) return null;
  if (r.weekdays.length && !r.weekdays.includes(local.weekday)) return null;
  if (r.lastSentAt && localParts(r.lastSentAt, tz).date === local.date) return null;

  const active = await c.db.select().from(subjects).where(eq(subjects.status, "active"));
  let due = 0;
  let fresh = 0;
  let best: { id: string; n: number } | null = null;
  for (const s of active) {
    const p = await sessionPreview(c, s.id);
    const n = p.due + p.checks;
    due += n;
    fresh += p.newAvailable;
    if (!best || n > best.n) best = { id: s.id, n };
  }
  // Studied already today: no nagging.
  const dayStart = new Date(now.getTime() - local.minutes * 60_000);
  const [done] = await c.db.select({ n: sql<number>`count(*)::int` }).from(attempts).where(sql`${attempts.at} >= ${dayStart}`);
  await c.db.update(reminders).set({ lastSentAt: now }).where(eq(reminders.id, r.id));
  if ((done?.n ?? 0) > 0 || due + fresh === 0) return null;

  const plans = best ? await c.db.select().from(studyPlans).where(eq(studyPlans.subjectId, best.id)).limit(1) : [];
  const where = plans[0]?.whenWhere?.trim();
  return {
    title: due ? `${due} repaso${due === 1 ? "" : "s"} para hoy` : "Hay material nuevo esperando",
    body: where ? `Tu plan: ${where}.` : due ? "Repasar ahora cuesta menos que volver a aprenderlo." : "Unos minutos bastan para empezar.",
    url: best ? `/materias/${best.id}` : "/",
    tag: "study",
  };
}

export async function weeklySummaryMessage(c: Ctx): Promise<PushMessage | null> {
  const w = await weeklySummary(c);
  if (!w.answers) return null;
  const parts = [`${w.studyDays} día${w.studyDays === 1 ? "" : "s"} de estudio`, `${w.answers} respuestas`];
  if (w.demonstrated.length) parts.push(`${w.demonstrated.length} concepto${w.demonstrated.length === 1 ? "" : "s"} demostrado${w.demonstrated.length === 1 ? "" : "s"}`);
  return { title: "Tu semana", body: parts.join(" · "), url: "/", tag: "weekly" };
}

/* ------------------------------ FSRS optimizer --------------------------- */

/** Review history per objective, as (rating, days since the previous review). */
export async function reviewHistories(db: Database): Promise<{ objectiveId: string; reviews: { rating: number; deltaDays: number }[] }[]> {
  const logs = await db.select({ objectiveId: reviewLogs.objectiveId, rating: reviewLogs.rating, at: reviewLogs.reviewTime }).from(reviewLogs).orderBy(asc(reviewLogs.objectiveId), asc(reviewLogs.reviewTime));
  const out = new Map<string, { rating: number; deltaDays: number }[]>();
  const last = new Map<string, Date>();
  for (const l of logs) {
    if (l.rating < 1 || l.rating > 4) continue;
    const prev = last.get(l.objectiveId);
    const list = out.get(l.objectiveId) ?? [];
    list.push({ rating: l.rating, deltaDays: prev ? Math.max(0, (l.at.getTime() - prev.getTime()) / 86_400_000) : 0 });
    out.set(l.objectiveId, list);
    last.set(l.objectiveId, l.at);
  }
  return [...out.entries()].map(([objectiveId, reviews]) => ({ objectiveId, reviews }));
}

/** Below this the fit is noise: the presets, tuned on very many learners, are the better guess. */
export const MIN_REVIEWS_TO_OPTIMIZE = 400;

export async function saveFsrsParams(db: Database, weights: number[], reviewsUsed: number, metrics: Record<string, unknown> = {}) {
  if (weights.length !== 34 || weights.some((w) => !Number.isFinite(w))) throw new Error(`Parámetros FSRS-7 inválidos (${weights.length} pesos)`);
  await db.transaction(async (tx) => {
    await tx.update(fsrsParams).set({ active: false }).where(eq(fsrsParams.active, true));
    await tx.insert(fsrsParams).values({ modelVersion: FSRS_MODEL_VERSION, weights, reviewsUsed, metrics, active: true });
  });
  clearSchedulerCache();
}

export async function fsrsStatus(db: Database) {
  const [[active], [count]] = await Promise.all([db.select().from(fsrsParams).where(eq(fsrsParams.active, true)).limit(1), db.select({ n: sql<number>`count(*)::int` }).from(reviewLogs)]);
  return { reviews: count?.n ?? 0, needed: MIN_REVIEWS_TO_OPTIMIZE, active: active ? { createdAt: active.createdAt, reviewsUsed: active.reviewsUsed } : null };
}

/** Go back to the preset parameters. */
export async function resetFsrsParams(db: Database) {
  await db.update(fsrsParams).set({ active: false }).where(and(eq(fsrsParams.active, true), inArray(fsrsParams.modelVersion, [FSRS_MODEL_VERSION])));
  clearSchedulerCache();
}
