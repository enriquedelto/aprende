/**
 * Study sessions: build the queue with the selector, choose which variant to show, take answers,
 * give hints, and re-queue what was missed until it is recalled once (E04).
 */
import { and, asc, attempts, desc, eq, gte, inArray, items, itemStats, sessionItems, sessions, sql, studyPlans, subjects, type Database } from "@aprende/db";
import { gradeItem, type GradeResult } from "@aprende/items";
import { buildSession, type EntryKind, type QueueEntry } from "@aprende/learning";
import { getLesson } from "./content";
import { getScheduler, getSetting, nowOf, policy, UserError, type Ctx } from "./context";
import { loadState, logEvent, recordAttempt, recordEvent, type AttemptOutcome } from "./state";
import { getGraph } from "./subjects";

const MAX_RELEARN = 2;
/** After this long what is due has changed: better a fresh queue than the old one. */
const RESUME_HOURS = 12;

/** What the client may see of an item: never the key. */
export interface PublicItem {
  id: string;
  type: string;
  payload: unknown;
  hintCount: number;
  transfer: boolean;
}

const publicItem = (it: typeof items.$inferSelect): PublicItem => ({ id: it.id, type: it.type, payload: it.payload, hintCount: it.hints.length, transfer: it.transfer });

/**
 * Choose the variant for an objective: verified, from the practice bank, the one seen longest ago
 * (never-seen first). Mastery checks avoid rubric-graded types so the proof is immediate; transfer
 * probes need a transfer item.
 */
export async function pickItem(db: Database, objectiveId: string, kind: EntryKind | "relearn" | "diagnostic", exclude: string[] = []): Promise<typeof items.$inferSelect | null> {
  const rows = await db
    .select({ item: items, lastShownAt: itemStats.lastShownAt, flagged: itemStats.flagged })
    .from(items)
    .leftJoin(itemStats, eq(itemStats.itemId, items.id))
    .where(and(eq(items.objectiveId, objectiveId), eq(items.status, "verified"), eq(items.pool, "practice")));
  let pool = rows.filter((r) => !exclude.includes(r.item.id) && !r.flagged);
  if (!pool.length) pool = rows.filter((r) => !r.flagged);
  if (kind === "transfer") pool = pool.filter((r) => r.item.transfer);
  else {
    const plain = pool.filter((r) => !r.item.transfer);
    if (plain.length) pool = plain;
  }
  if (kind === "mastery_check" || kind === "diagnostic") {
    const immediate = pool.filter((r) => r.item.type !== "explain");
    if (immediate.length) pool = immediate;
  }
  pool.sort((a, b) => (a.lastShownAt?.getTime() ?? 0) - (b.lastShownAt?.getTime() ?? 0) || a.item.id.localeCompare(b.item.id));
  return pool[0]?.item ?? null;
}

/** For a transfer probe any objective of the concept will do. */
async function pickTransferItem(db: Database, conceptId: string) {
  const rows = await db.select().from(items).where(and(eq(items.conceptId, conceptId), eq(items.status, "verified"), eq(items.pool, "practice"), eq(items.transfer, true))).limit(1);
  return rows[0] ?? null;
}

export interface StartOptions {
  subjectId: string;
  budgetMinutes?: number;
  maxNew?: number;
}

/**
 * The session left halfway, if it is still worth going back to. Only the latest one counts, so
 * starting another replaces it without touching what was recorded.
 */
export async function resumableSession(c: Ctx, subjectId: string): Promise<{ sessionId: string; remaining: number } | null> {
  const [last] = await c.db.select().from(sessions).where(and(eq(sessions.subjectId, subjectId), eq(sessions.kind, "daily"))).orderBy(desc(sessions.startedAt)).limit(1);
  if (!last || last.endedAt || nowOf(c).getTime() - last.startedAt.getTime() > RESUME_HOURS * 3_600_000) return null;
  const [left] = await c.db
    .select({ n: sql<number>`count(*)::int` })
    .from(sessionItems)
    .innerJoin(items, eq(items.id, sessionItems.itemId))
    .where(and(eq(sessionItems.sessionId, last.id), eq(sessionItems.status, "pending"), eq(items.status, "verified")));
  return left?.n ? { sessionId: last.id, remaining: left.n } : null;
}

/** Builds and stores a new session. With nothing to ask, nothing is stored and `sessionId` is null. */
export async function startSession(c: Ctx, opts: StartOptions): Promise<{ sessionId: string | null; total: number; waitingForContent: number }> {
  const [subject] = await c.db.select().from(subjects).where(eq(subjects.id, opts.subjectId)).limit(1);
  if (!subject) throw new UserError("Materia desconocida");
  const [plan] = await c.db.select().from(studyPlans).where(eq(studyPlans.subjectId, opts.subjectId)).limit(1);
  const budgetMinutes = opts.budgetMinutes ?? plan?.dailyMinutes ?? (await getSetting(c.db, "session.dailyMinutes"));
  const maxNew = opts.maxNew ?? plan?.maxNewPerDay ?? (await getSetting(c.db, "session.maxNew"));
  const now = nowOf(c);

  const [graph, state, { scheduler }] = await Promise.all([getGraph(c.db, opts.subjectId), loadState(c.db, opts.subjectId), getScheduler(c.db)]);

  // Only offer objectives that have something to ask; content for the rest is generated in the background.
  const ready = await c.db.selectDistinct({ objectiveId: items.objectiveId }).from(items).where(and(eq(items.subjectId, opts.subjectId), eq(items.status, "verified"), eq(items.pool, "practice")));
  const readySet = new Set(ready.map((r) => r.objectiveId));
  const objectives = graph.objectives.filter((o) => readySet.has(o.id));

  // New material already introduced today counts against the daily limit.
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const [introduced] = await c.db
    .select({ n: sql<number>`count(distinct ${sessionItems.objectiveId})::int` })
    .from(sessionItems)
    .innerJoin(sessions, eq(sessions.id, sessionItems.sessionId))
    .where(and(eq(sessionItems.subjectId, opts.subjectId), eq(sessionItems.kind, "new"), eq(sessionItems.status, "done"), gte(sessions.startedAt, dayStart)));

  const queue = buildSession(graph.concepts, objectives, state, scheduler, { now, budgetMinutes, maxNew: Math.max(0, maxNew - (introduced?.n ?? 0)) }, policy());

  const rows: (typeof sessionItems.$inferInsert)[] = [];
  for (const e of queue) {
    const item = e.kind === "transfer" ? await pickTransferItem(c.db, e.conceptId) : await pickItem(c.db, e.objectiveId, e.kind);
    if (!item) continue;
    rows.push({ sessionId: "", position: rows.length, kind: e.kind, subjectId: opts.subjectId, conceptId: e.conceptId, objectiveId: item.objectiveId, itemId: item.id, reason: e.reason, detail: { ...e.detail, evidence: e.evidence, estMinutes: e.estMinutes } });
  }

  const waitingForContent = graph.objectives.length - objectives.length;
  if (!rows.length) return { sessionId: null, total: 0, waitingForContent };
  const [s] = await c.db.insert(sessions).values({ subjectId: opts.subjectId, kind: "daily", budgetMinutes, startedAt: now }).returning();
  await c.db.insert(sessionItems).values(rows.map((r) => ({ ...r, sessionId: s!.id })));
  return { sessionId: s!.id, total: rows.length, waitingForContent };
}

export interface SessionStep {
  sessionItemId: string;
  position: number;
  remaining: number;
  kind: (typeof sessionItems.$inferSelect)["kind"];
  conceptId: string;
  reason: string;
  detail: Record<string, unknown>;
  item: PublicItem;
  /** Present the first time a concept comes up as new: read, then retrieve. */
  lesson: Awaited<ReturnType<typeof getLesson>>;
  /** Mastery checks, exams and diagnostics are answered without hints or the solution. */
  unaidedOnly: boolean;
}

export async function nextStep(c: Ctx, sessionId: string): Promise<SessionStep | null> {
  const pending = await c.db.select().from(sessionItems).where(and(eq(sessionItems.sessionId, sessionId), eq(sessionItems.status, "pending"))).orderBy(asc(sessionItems.position));
  const cur = pending[0];
  if (!cur || !cur.itemId) return null;
  const [item] = await c.db.select().from(items).where(eq(items.id, cur.itemId)).limit(1);
  if (!item || item.status !== "verified") {
    // The item was reported or retired while queued: drop this step and move on.
    await c.db.update(sessionItems).set({ status: "skipped" }).where(eq(sessionItems.id, cur.id));
    return nextStep(c, sessionId);
  }
  let lesson: SessionStep["lesson"] = null;
  if (cur.kind === "new") {
    const [earlier] = await c.db.select({ id: sessionItems.id }).from(sessionItems).where(and(eq(sessionItems.sessionId, sessionId), eq(sessionItems.conceptId, cur.conceptId), eq(sessionItems.kind, "new"), eq(sessionItems.status, "done"))).limit(1);
    if (!earlier) lesson = await getLesson(c.db, cur.conceptId);
  }
  return { sessionItemId: cur.id, position: cur.position, remaining: pending.length, kind: cur.kind, conceptId: cur.conceptId, reason: cur.reason, detail: cur.detail, item: publicItem(item), lesson, unaidedOnly: ["mastery_check", "exam", "diagnostic"].includes(cur.kind) };
}

/** Every pending step at once, so the client can keep going through a session without a connection. */
export async function sessionQueue(c: Ctx, sessionId: string): Promise<SessionStep[]> {
  const all = await c.db.select().from(sessionItems).where(eq(sessionItems.sessionId, sessionId)).orderBy(asc(sessionItems.position));
  const pending = all.filter((s) => s.status === "pending" && s.itemId);
  if (!pending.length) return [];
  const rows = await c.db.select().from(items).where(inArray(items.id, pending.map((p) => p.itemId!)));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const introduced = new Set(all.filter((s) => s.kind === "new" && s.status === "done").map((s) => s.conceptId));
  const out: SessionStep[] = [];
  for (const cur of pending) {
    const item = byId.get(cur.itemId!);
    if (!item || item.status !== "verified") continue;
    let lesson: SessionStep["lesson"] = null;
    if (cur.kind === "new" && !introduced.has(cur.conceptId)) {
      lesson = await getLesson(c.db, cur.conceptId);
      introduced.add(cur.conceptId);
    }
    out.push({ sessionItemId: cur.id, position: cur.position, remaining: pending.length - out.length, kind: cur.kind, conceptId: cur.conceptId, reason: cur.reason, detail: cur.detail, item: publicItem(item), lesson, unaidedOnly: ["mastery_check", "exam", "diagnostic"].includes(cur.kind) });
  }
  return out;
}

export async function markLessonSeen(c: Ctx, conceptId: string, sessionId?: string) {
  return recordEvent(c, { type: "lesson_seen", conceptId, sessionId });
}

/** Hints come one at a time and each one is recorded: it lowers how much the answer will count. */
export async function requestHint(c: Ctx, sessionItemId: string, index: number): Promise<{ hint: string | null; more: boolean }> {
  const [si] = await c.db.select().from(sessionItems).where(eq(sessionItems.id, sessionItemId)).limit(1);
  if (!si?.itemId) throw new UserError("Paso desconocido");
  if (["mastery_check", "exam", "diagnostic"].includes(si.kind)) throw new UserError("Esta pregunta se responde sin pistas");
  const [item] = await c.db.select().from(items).where(eq(items.id, si.itemId)).limit(1);
  const hint = item?.hints[index] ?? null;
  if (hint) await logEvent(c, { type: "hint_shown", subjectId: si.subjectId, conceptId: si.conceptId, sessionId: si.sessionId, payload: { itemId: si.itemId, index } });
  return { hint, more: index + 1 < (item?.hints.length ?? 0) };
}

export interface AnswerInput {
  sessionItemId: string;
  response: unknown;
  confidence?: number | null;
  hintsUsed?: number;
  /** The learner gave up and asked for the solution. */
  solutionRevealed?: boolean;
  latencyMs?: number | null;
  clientId?: string | null;
  at?: Date;
}

export interface Feedback {
  attemptId: string;
  grade: GradeResult;
  /** Shown only now, after the answer is in. */
  solution: { key: unknown; explanation: string };
  stage: string | null;
  stageChanged: boolean;
  pKnown: number | null;
  nextDueAt: Date | null;
  requeued: boolean;
  misconception: string | null;
}

const CONTEXT_OF: Record<(typeof sessionItems.$inferSelect)["kind"], "practice" | "review" | "mastery_check" | "lesson" | "diagnostic" | "exam"> = {
  review: "review",
  practice: "practice",
  new: "lesson",
  mastery_check: "mastery_check",
  transfer: "review",
  relearn: "practice",
  diagnostic: "diagnostic",
  exam: "exam",
};

export async function answer(c: Ctx, input: AnswerInput): Promise<Feedback> {
  const [si] = await c.db.select().from(sessionItems).where(eq(sessionItems.id, input.sessionItemId)).limit(1);
  if (!si?.itemId) throw new UserError("Paso desconocido");
  if (si.status === "done" && !input.clientId) throw new UserError("Esta pregunta ya está respondida");
  const unaidedOnly = ["mastery_check", "exam", "diagnostic"].includes(si.kind);
  // A proof with help is not a proof: such an answer is stored as plain practice instead.
  const helped = (input.hintsUsed ?? 0) > 0 || input.solutionRevealed === true;
  const context = unaidedOnly && helped ? "practice" : CONTEXT_OF[si.kind];

  const outcome: AttemptOutcome = await recordAttempt(c, { itemId: si.itemId, response: input.response, context, sessionId: si.sessionId, confidence: input.confidence, hintsUsed: input.hintsUsed, solutionRevealed: input.solutionRevealed, latencyMs: input.latencyMs, clientId: input.clientId, at: input.at });
  await c.db.update(sessionItems).set({ status: "done", attemptId: outcome.attemptId }).where(eq(sessionItems.id, si.id));

  const [item] = await c.db.select().from(items).where(eq(items.id, si.itemId)).limit(1);
  const failed = outcome.grade.status === "graded" && (!outcome.grade.correct || input.solutionRevealed === true);

  // Successive relearning: what was missed comes back later in the session, with another variant.
  let requeued = false;
  if (failed && !outcome.duplicate && si.kind !== "exam" && si.kind !== "diagnostic") {
    const [{ n } = { n: 0 }] = await c.db.select({ n: sql<number>`count(*)::int` }).from(sessionItems).where(and(eq(sessionItems.sessionId, si.sessionId), eq(sessionItems.objectiveId, si.objectiveId), eq(sessionItems.kind, "relearn")));
    if (n < MAX_RELEARN) {
      const variant = (await pickItem(c.db, si.objectiveId, "relearn", [si.itemId])) ?? item!;
      const [{ last } = { last: 0 }] = await c.db.select({ last: sql<number>`coalesce(max(${sessionItems.position}), 0)::int` }).from(sessionItems).where(eq(sessionItems.sessionId, si.sessionId));
      await c.db.insert(sessionItems).values({ sessionId: si.sessionId, position: last + 1, kind: "relearn", subjectId: si.subjectId, conceptId: si.conceptId, objectiveId: si.objectiveId, itemId: variant.id, reason: "relearn", detail: { evidence: ["E04"] } });
      requeued = true;
    }
  }

  const fx = outcome.effects;

  // The estimate just crossed the bar: ask for the unaided proof now rather than next session.
  if (fx && !outcome.duplicate && !fx.mastery.checkPassedAt && !fx.mastery.skipped && fx.mastery.pKnown >= policy().masteryThreshold && si.kind !== "exam" && si.kind !== "diagnostic") {
    const [queued] = await c.db.select({ id: sessionItems.id }).from(sessionItems).where(and(eq(sessionItems.sessionId, si.sessionId), eq(sessionItems.conceptId, si.conceptId), eq(sessionItems.kind, "mastery_check"))).limit(1);
    const check = queued ? null : await pickItem(c.db, si.objectiveId, "mastery_check", [si.itemId]);
    if (check) {
      const [{ last } = { last: 0 }] = await c.db.select({ last: sql<number>`coalesce(max(${sessionItems.position}), 0)::int` }).from(sessionItems).where(eq(sessionItems.sessionId, si.sessionId));
      await c.db.insert(sessionItems).values({ sessionId: si.sessionId, position: last + 1, kind: "mastery_check", subjectId: si.subjectId, conceptId: si.conceptId, objectiveId: check.objectiveId, itemId: check.id, reason: "ready_for_check", detail: { pKnown: fx.mastery.pKnown, evidence: ["E14", "E16"] } });
    }
  }

  return {
    attemptId: outcome.attemptId,
    grade: outcome.grade,
    solution: { key: item!.key, explanation: item!.explanation },
    stage: fx?.mastery.stage ?? null,
    stageChanged: fx ? fx.stageBefore !== fx.mastery.stage : false,
    pKnown: fx?.mastery.pKnown ?? null,
    nextDueAt: fx?.memory?.dueAt ?? null,
    requeued,
    misconception: outcome.grade.status === "graded" ? (outcome.grade.misconception ?? null) : null,
  };
}

/** Check an answer without recording anything (used to preview a card being written). */
export function previewGrade(type: string, payload: unknown, key: unknown, response: unknown) {
  return gradeItem(type, payload, key, response);
}

export async function skipStep(c: Ctx, sessionItemId: string) {
  await c.db.update(sessionItems).set({ status: "skipped" }).where(and(eq(sessionItems.id, sessionItemId), eq(sessionItems.status, "pending")));
}

export async function finishSession(c: Ctx, sessionId: string) {
  const list = await c.db.select().from(sessionItems).where(eq(sessionItems.sessionId, sessionId));
  const ids = list.flatMap((s) => (s.attemptId ? [s.attemptId] : []));
  const rows = ids.length ? await c.db.select().from(attempts).where(inArray(attempts.id, ids)) : [];
  const graded = rows.filter((r) => r.score != null);
  const first = new Map<string, typeof attempts.$inferSelect>();
  for (const r of [...graded].sort((a, b) => a.at.getTime() - b.at.getTime())) if (!first.has(r.objectiveId)) first.set(r.objectiveId, r);
  const firstTry = [...first.values()];
  const summary = {
    answered: rows.length,
    pendingGrades: rows.length - graded.length,
    objectives: first.size,
    // First answers are the honest measure; repeats inside the session are relearning.
    firstTryCorrect: firstTry.filter((r) => r.correct).length,
    firstTryAccuracy: firstTry.length ? firstTry.filter((r) => r.correct).length / firstTry.length : null,
    newIntroduced: new Set(list.filter((s) => s.kind === "new" && s.status === "done").map((s) => s.objectiveId)).size,
    reviews: list.filter((s) => s.kind === "review" && s.status === "done").length,
    hintsUsed: rows.reduce((t, r) => t + r.hintsUsed, 0),
    revealed: rows.filter((r) => r.solutionRevealed).length,
    minutes: rows.reduce((t, r) => t + (r.latencyMs ?? 0), 0) / 60000,
  };
  await c.db.update(sessionItems).set({ status: "skipped" }).where(and(eq(sessionItems.sessionId, sessionId), eq(sessionItems.status, "pending")));
  await c.db.update(sessions).set({ endedAt: nowOf(c), summary }).where(eq(sessions.id, sessionId));
  return summary;
}

/** How many reviews are due and how much new material is available, for the home screen. */
export async function sessionPreview(c: Ctx, subjectId: string) {
  const [graph, state, { scheduler }] = await Promise.all([getGraph(c.db, subjectId), loadState(c.db, subjectId), getScheduler(c.db)]);
  const queue: QueueEntry[] = buildSession(graph.concepts, graph.objectives, state, scheduler, { now: nowOf(c), budgetMinutes: 10_000, maxNew: 10_000, maxNewConcepts: 10_000 }, policy());
  return { due: queue.filter((q) => q.kind === "review").length, newAvailable: queue.filter((q) => q.kind === "new").length, checks: queue.filter((q) => q.kind === "mastery_check").length };
}
