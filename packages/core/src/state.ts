/**
 * Persistence of the learner state.
 *
 * `recordAttempt` is the only way evidence enters the system: it grades with the item type, appends
 * the attempt and advances the derived state with the same pure function replay uses.
 * `rebuild` drops the derived state of a subject and recomputes it from the log (D04).
 */
import { abilityEstimates, and, asc, attempts, concepts, contentReports, eq, events, gradingResults, inArray, items, itemStats, masteryStates, memoryStates, misconceptionAttempts, misconceptions, objectives, reviewLogs, sql, type Database } from "@aprende/db";
import { gradeItem, guessChance, type GradeResult } from "@aprende/items";
import { applyAttempt, applyEvent, emptyState, FSRS_MODEL_VERSION, newMastery, type Attempt, type AttemptContext, type AttemptEffects, type ConceptMastery, type LearnerState, type LearningEvent, type MemoryState, type Scheduler } from "@aprende/learning";
import { getScheduler, nowOf, policy, UserError, type Ctx } from "./context";

type Tx = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

/* ----------------------------- row ↔ state ------------------------------ */

const toMemory = (r: typeof memoryStates.$inferSelect): MemoryState => ({
  cardId: r.objectiveId,
  stability: r.stability,
  stabilityFast: r.stabilityFast,
  difficulty: r.difficulty,
  dueAt: r.dueAt,
  lastReviewAt: r.lastReviewAt,
  state: r.state,
  scheduleStatus: r.scheduleStatus,
  reps: r.reps,
  lapses: r.lapses,
  scheduledDays: r.scheduledDays,
  learningStep: r.learningStep,
});

const toMastery = (r: typeof masteryStates.$inferSelect): ConceptMastery => ({
  conceptId: r.conceptId,
  pKnown: r.pKnown,
  stage: r.stage,
  skipped: r.skipped,
  seen: r.seen,
  attempts: r.attempts,
  unaidedCorrect: r.unaidedCorrect,
  checkPassedAt: r.checkPassedAt,
  spacedPassAt: r.spacedPassAt,
  transferPassAt: r.transferPassAt,
  lastAttemptAt: r.lastAttemptAt,
});

async function saveMemory(tx: Tx, subjectId: string, m: MemoryState) {
  const row = { objectiveId: m.cardId, subjectId, stability: m.stability, stabilityFast: m.stabilityFast, difficulty: m.difficulty, dueAt: m.dueAt, lastReviewAt: m.lastReviewAt, state: m.state, scheduleStatus: m.scheduleStatus, reps: m.reps, lapses: m.lapses, scheduledDays: m.scheduledDays, learningStep: m.learningStep };
  await tx.insert(memoryStates).values(row).onConflictDoUpdate({ target: memoryStates.objectiveId, set: { ...row, updatedAt: new Date() } });
}

async function saveMastery(tx: Tx, subjectId: string, m: ConceptMastery) {
  const row = { conceptId: m.conceptId, subjectId, pKnown: m.pKnown, stage: m.stage, skipped: m.skipped, seen: m.seen, attempts: m.attempts, unaidedCorrect: m.unaidedCorrect, checkPassedAt: m.checkPassedAt, spacedPassAt: m.spacedPassAt, transferPassAt: m.transferPassAt, lastAttemptAt: m.lastAttemptAt };
  await tx.insert(masteryStates).values(row).onConflictDoUpdate({ target: masteryStates.conceptId, set: { ...row, updatedAt: new Date() } });
}

/** Whole derived state of a subject, for the selector and the dashboard. */
export async function loadState(db: Database, subjectId: string): Promise<LearnerState> {
  const state = emptyState();
  const [mem, mas, abil] = await Promise.all([
    db.select().from(memoryStates).where(eq(memoryStates.subjectId, subjectId)),
    db.select().from(masteryStates).where(eq(masteryStates.subjectId, subjectId)),
    db.select().from(abilityEstimates).where(eq(abilityEstimates.subjectId, subjectId)),
  ]);
  for (const r of mem) state.memory.set(r.objectiveId, toMemory(r));
  for (const r of mas) state.mastery.set(r.conceptId, toMastery(r));
  for (const r of abil) state.ability.set(r.subjectId, { subjectId: r.subjectId, theta: r.theta, attempts: r.attempts });
  return state;
}

/* -------------------------------- attempts ------------------------------- */

export interface AttemptInput {
  itemId: string;
  response: unknown;
  context: AttemptContext;
  sessionId?: string | null;
  /** 0..1, asked before the solution is shown. */
  confidence?: number | null;
  hintsUsed?: number;
  solutionRevealed?: boolean;
  latencyMs?: number | null;
  clientId?: string | null;
  /** When the answer was given, for answers queued offline. Defaults to now. */
  at?: Date;
}

export interface AttemptOutcome {
  attemptId: string;
  grade: GradeResult;
  /** Null while a rubric grade is pending: the state has not moved yet. */
  effects: AttemptEffects | null;
  duplicate: boolean;
}

function toLearningAttempt(a: typeof attempts.$inferSelect, score: number, correct: boolean): Attempt {
  return { id: a.id, at: a.at, sessionId: a.sessionId, subjectId: a.subjectId, conceptId: a.conceptId, objectiveId: a.objectiveId, itemId: a.itemId, context: a.context, score, correct, confidence: a.confidence, hintsUsed: a.hintsUsed, solutionRevealed: a.solutionRevealed, latencyMs: a.latencyMs, transfer: a.transfer, guess: a.guess, difficultyPrior: a.difficultyPrior };
}

/** Load only what one attempt touches, apply it, and write back. */
async function advance(tx: Tx, scheduler: Scheduler, paramsId: string | null, row: typeof attempts.$inferSelect, score: number, correct: boolean): Promise<AttemptEffects> {
  const state = emptyState();
  const [[mem], [mas], [st], [ab]] = await Promise.all([
    tx.select().from(memoryStates).where(eq(memoryStates.objectiveId, row.objectiveId)).limit(1),
    tx.select().from(masteryStates).where(eq(masteryStates.conceptId, row.conceptId)).limit(1),
    tx.select().from(itemStats).where(eq(itemStats.itemId, row.itemId)).limit(1),
    tx.select().from(abilityEstimates).where(eq(abilityEstimates.subjectId, row.subjectId)).limit(1),
  ]);
  if (mem) state.memory.set(row.objectiveId, toMemory(mem));
  if (mas) state.mastery.set(row.conceptId, toMastery(mas));
  if (st) state.items.set(row.itemId, { itemId: st.itemId, attempts: st.attempts, correct: st.correct, difficulty: st.difficulty, confidentWrong: st.confidentWrong, flagged: st.flagged });
  if (ab) state.ability.set(row.subjectId, { subjectId: ab.subjectId, theta: ab.theta, attempts: ab.attempts });
  if (row.sessionId) {
    const earlier = await tx.select({ id: attempts.id }).from(attempts).where(and(eq(attempts.sessionId, row.sessionId), eq(attempts.objectiveId, row.objectiveId), sql`${attempts.id} <> ${row.id}`, sql`${attempts.score} is not null`)).limit(1);
    if (earlier.length) state.sessionSeen.add(`${row.sessionId}:${row.objectiveId}`);
    const failed = await tx.select({ id: attempts.id }).from(attempts).where(and(eq(attempts.sessionId, row.sessionId), eq(attempts.objectiveId, row.objectiveId), sql`${attempts.id} <> ${row.id}`, sql`(${attempts.correct} = false or ${attempts.hintsUsed} > 0 or ${attempts.solutionRevealed})`)).limit(1);
    if (failed.length) state.sessionFailed.add(`${row.sessionId}:${row.objectiveId}`);
  }
  const predicted = mem ? scheduler.retrievability(toMemory(mem), row.at) : null;
  const wasFlagged = st?.flagged ?? false;
  const fx = applyAttempt(state, toLearningAttempt(row, score, correct), scheduler, policy());
  await persistEffects(tx, row, fx, predicted, paramsId);
  if (fx.item.flagged && !wasFlagged) {
    await tx.insert(contentReports).values({ targetType: "item", targetId: row.itemId, origin: "auto", note: "Fallada siempre o con mucha seguridad: revisar la clave" });
  }
  return fx;
}

async function persistEffects(tx: Tx, row: typeof attempts.$inferSelect, fx: AttemptEffects, predicted: number | null, paramsId: string | null) {
  if (fx.memory) await saveMemory(tx, row.subjectId, fx.memory);
  if (fx.reviewLog) {
    await tx.insert(reviewLogs).values({ attemptId: row.id, objectiveId: row.objectiveId, rating: fx.rating ?? 0, reviewTime: row.at, predicted, snapshot: fx.reviewLog as unknown as Record<string, unknown>, modelVersion: FSRS_MODEL_VERSION, paramsId });
  }
  await saveMastery(tx, row.subjectId, fx.mastery);
  const stats = { itemId: fx.item.itemId, attempts: fx.item.attempts, correct: fx.item.correct, difficulty: fx.item.difficulty, confidentWrong: fx.item.confidentWrong, flagged: fx.item.flagged, lastShownAt: row.at };
  await tx.insert(itemStats).values(stats).onConflictDoUpdate({ target: itemStats.itemId, set: stats });
  const ab = { subjectId: fx.ability.subjectId, theta: fx.ability.theta, attempts: fx.ability.attempts };
  await tx.insert(abilityEstimates).values(ab).onConflictDoUpdate({ target: abilityEstimates.subjectId, set: ab });
}

/** A named wrong idea: count it when it shows, and let clean unaided answers retire it. */
async function trackMisconception(tx: Tx, row: typeof attempts.$inferSelect, label: string | null | undefined, unaidedCorrect: boolean) {
  if (label?.trim()) {
    const [m] = await tx
      .insert(misconceptions)
      .values({ subjectId: row.subjectId, conceptId: row.conceptId, label: label.trim(), firstSeenAt: row.at, lastSeenAt: row.at })
      .onConflictDoUpdate({ target: [misconceptions.conceptId, misconceptions.label], set: { count: sql`${misconceptions.count} + 1`, lastSeenAt: row.at, status: "open", cleanSince: 0, resolvedAt: null } })
      .returning({ id: misconceptions.id });
    await tx.insert(misconceptionAttempts).values({ misconceptionId: m!.id, attemptId: row.id }).onConflictDoNothing();
  } else if (unaidedCorrect) {
    await tx.update(misconceptions).set({ cleanSince: sql`${misconceptions.cleanSince} + 1` }).where(and(eq(misconceptions.conceptId, row.conceptId), eq(misconceptions.status, "open")));
    await tx.update(misconceptions).set({ status: "resolved", resolvedAt: row.at }).where(and(eq(misconceptions.conceptId, row.conceptId), eq(misconceptions.status, "open"), sql`${misconceptions.cleanSince} >= 3`));
  }
}

export async function recordAttempt(c: Ctx, input: AttemptInput): Promise<AttemptOutcome> {
  if (input.clientId) {
    const [dup] = await c.db.select().from(attempts).where(eq(attempts.clientId, input.clientId)).limit(1);
    if (dup) return { attemptId: dup.id, grade: dup.score == null ? { status: "pending", reason: "rubric" } : { status: "graded", score: dup.score, correct: dup.correct ?? false }, effects: null, duplicate: true };
  }
  const [item] = await c.db.select().from(items).where(eq(items.id, input.itemId)).limit(1);
  if (!item) throw new UserError("Esa pregunta ya no existe");
  // Reserved items measure; using one in practice would spoil the measurement (D06).
  if (item.pool === "reserved" && input.context !== "exam") throw new UserError("Esa pregunta está reservada para exámenes");

  const grade = gradeItem(item.type, item.payload, item.key, input.response);
  const { scheduler, paramsId } = await getScheduler(c.db);
  const at = input.at ?? nowOf(c);

  return c.db.transaction(async (tx) => {
    const [row] = await tx
      .insert(attempts)
      .values({
        at,
        sessionId: input.sessionId ?? null,
        subjectId: item.subjectId,
        conceptId: item.conceptId,
        objectiveId: item.objectiveId,
        itemId: item.id,
        context: input.context,
        response: input.response as object,
        score: grade.status === "graded" ? grade.score : null,
        correct: grade.status === "graded" ? grade.correct : null,
        confidence: input.confidence ?? null,
        hintsUsed: input.hintsUsed ?? 0,
        solutionRevealed: input.solutionRevealed ?? false,
        latencyMs: input.latencyMs ?? null,
        transfer: item.transfer,
        guess: guessChance(item.type, item.payload),
        difficultyPrior: item.difficultyPrior,
        detail: grade.status === "graded" ? { parts: grade.parts ?? [], misconception: grade.misconception ?? null } : {},
        clientId: input.clientId ?? null,
      })
      .returning();
    if (grade.status === "pending") return { attemptId: row!.id, grade, effects: null, duplicate: false };
    const fx = await advance(tx, scheduler, paramsId, row!, grade.score, grade.correct);
    await trackMisconception(tx, row!, grade.misconception, fx.unaided);
    return { attemptId: row!.id, grade, effects: fx, duplicate: false };
  });
}

/**
 * A rubric grade arrives after the fact. It is appended, and because it may land between later
 * attempts, the subject is rebuilt from the log so the result is the same as if it had been instant.
 */
export async function finalizeGrade(c: Ctx, attemptId: string, result: { score: number; correct: boolean; criteria: { id: string; met: number; quote: string; note: string }[]; feedback: string; misconception: string | null; model?: string; promptVersion?: string }) {
  const [row] = await c.db.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
  if (!row) throw new UserError("Intento desconocido");
  await c.db.insert(gradingResults).values({ attemptId, score: result.score, correct: result.correct, criteria: result.criteria, feedback: result.feedback, misconception: result.misconception, model: result.model, promptVersion: result.promptVersion });
  await rebuild(c.db, row.subjectId);
  const unaided = result.correct && !row.solutionRevealed && row.hintsUsed === 0;
  await trackMisconception(c.db, row, result.misconception, unaided);
}

/** Attempts with their final grade: the deterministic one, or the latest rubric result. Ungraded ones are left out. */
export async function effectiveAttempts(db: Database, subjectId: string) {
  const rows = await db.select().from(attempts).where(eq(attempts.subjectId, subjectId)).orderBy(asc(attempts.at), asc(attempts.id));
  const pendingIds = rows.filter((r) => r.score == null).map((r) => r.id);
  const grades = pendingIds.length ? await db.select().from(gradingResults).where(inArray(gradingResults.attemptId, pendingIds)).orderBy(asc(gradingResults.createdAt)) : [];
  const latest = new Map(grades.map((g) => [g.attemptId, g]));
  return rows.flatMap((r) => {
    if (r.score != null) return [{ row: r, score: r.score, correct: r.correct ?? false }];
    const g = latest.get(r.id);
    return g ? [{ row: r, score: g.score, correct: g.correct }] : [];
  });
}

const STATE_EVENTS = ["lesson_seen", "concept_skipped", "concept_unskipped", "prior_set"] as const;

async function stateEvents(db: Database, subjectId: string): Promise<LearningEvent[]> {
  const rows = await db.select().from(events).where(and(eq(events.subjectId, subjectId), inArray(events.type, [...STATE_EVENTS]))).orderBy(asc(events.at), asc(events.id));
  return rows.flatMap((e): LearningEvent[] => {
    if (!e.conceptId) return [];
    if (e.type === "prior_set") return [{ type: "prior_set", at: e.at, conceptId: e.conceptId, pKnown: Number((e.payload as { pKnown?: number }).pKnown ?? 0.5) }];
    return [{ type: e.type as "lesson_seen" | "concept_skipped" | "concept_unskipped", at: e.at, conceptId: e.conceptId }];
  });
}

/** Drop and recompute everything derived for a subject. Returns how much was replayed. */
export async function rebuild(db: Database, subjectId: string) {
  const { scheduler, paramsId } = await getScheduler(db);
  const [list, evs] = await Promise.all([effectiveAttempts(db, subjectId), stateEvents(db, subjectId)]);
  const state = emptyState();
  const logs: (typeof reviewLogs.$inferInsert)[] = [];
  const lastShown = new Map<string, Date>();

  type Step = { at: Date; seq: number; ev?: LearningEvent; a?: (typeof list)[number] };
  const timeline: Step[] = [...evs.map((ev, i) => ({ at: ev.at, seq: i, ev })), ...list.map((a, i) => ({ at: a.row.at, seq: evs.length + i, a }))].sort((x, y) => x.at.getTime() - y.at.getTime() || x.seq - y.seq);
  for (const step of timeline) {
    if (step.ev) applyEvent(state, step.ev, policy());
    else if (step.a) {
      const { row, score, correct } = step.a;
      const before = state.memory.get(row.objectiveId);
      const predicted = before ? scheduler.retrievability(before, row.at) : null;
      const fx = applyAttempt(state, toLearningAttempt(row, score, correct), scheduler, policy());
      lastShown.set(row.itemId, row.at);
      if (fx.reviewLog) logs.push({ attemptId: row.id, objectiveId: row.objectiveId, rating: fx.rating ?? 0, reviewTime: row.at, predicted, snapshot: fx.reviewLog as unknown as Record<string, unknown>, modelVersion: FSRS_MODEL_VERSION, paramsId });
    }
  }

  await db.transaction(async (tx) => {
    const attemptIds = list.map((a) => a.row.id);
    const subjectItems = (await tx.select({ id: items.id }).from(items).where(eq(items.subjectId, subjectId))).map((i) => i.id);
    await tx.delete(memoryStates).where(eq(memoryStates.subjectId, subjectId));
    await tx.delete(masteryStates).where(eq(masteryStates.subjectId, subjectId));
    await tx.delete(abilityEstimates).where(eq(abilityEstimates.subjectId, subjectId));
    if (subjectItems.length) await tx.delete(itemStats).where(inArray(itemStats.itemId, subjectItems));
    const allAttemptIds = (await tx.select({ id: attempts.id }).from(attempts).where(eq(attempts.subjectId, subjectId))).map((a) => a.id);
    if (allAttemptIds.length) await tx.delete(reviewLogs).where(inArray(reviewLogs.attemptId, allAttemptIds));
    for (const m of state.memory.values()) await saveMemory(tx, subjectId, m);
    for (const m of state.mastery.values()) await saveMastery(tx, subjectId, m);
    for (const s of state.items.values()) await tx.insert(itemStats).values({ itemId: s.itemId, attempts: s.attempts, correct: s.correct, difficulty: s.difficulty, confidentWrong: s.confidentWrong, flagged: s.flagged, lastShownAt: lastShown.get(s.itemId) ?? null });
    for (const a of state.ability.values()) await tx.insert(abilityEstimates).values({ subjectId: a.subjectId, theta: a.theta, attempts: a.attempts });
    for (let i = 0; i < logs.length; i += 500) await tx.insert(reviewLogs).values(logs.slice(i, i + 500));
    void attemptIds;
  });
  return { attempts: list.length, events: evs.length, objectives: state.memory.size, concepts: state.mastery.size };
}

/* --------------------------------- events -------------------------------- */

export async function recordEvent(c: Ctx, e: { type: (typeof STATE_EVENTS)[number]; conceptId: string; pKnown?: number; sessionId?: string | null }): Promise<ConceptMastery> {
  const [concept] = await c.db.select().from(concepts).where(eq(concepts.id, e.conceptId)).limit(1);
  if (!concept) throw new UserError("Concepto desconocido");
  const at = nowOf(c);
  return c.db.transaction(async (tx) => {
    await tx.insert(events).values({ at, type: e.type, subjectId: concept.subjectId, conceptId: e.conceptId, sessionId: e.sessionId ?? null, payload: e.type === "prior_set" ? { pKnown: e.pKnown ?? 0.5 } : {} });
    const state = emptyState();
    const [mas] = await tx.select().from(masteryStates).where(eq(masteryStates.conceptId, e.conceptId)).limit(1);
    if (mas) state.mastery.set(e.conceptId, toMastery(mas));
    const ev: LearningEvent = e.type === "prior_set" ? { type: "prior_set", at, conceptId: e.conceptId, pKnown: e.pKnown ?? 0.5 } : { type: e.type, at, conceptId: e.conceptId };
    const m = applyEvent(state, ev, policy());
    await saveMastery(tx, concept.subjectId, m);
    return m;
  });
}

/** Telemetry that does not change the state (hint shown, solution revealed, session paused…). */
export async function logEvent(c: Ctx, e: { type: string; subjectId?: string | null; conceptId?: string | null; sessionId?: string | null; payload?: Record<string, unknown> }) {
  if ((STATE_EVENTS as readonly string[]).includes(e.type)) throw new Error("Usa recordEvent para eventos que cambian el estado");
  await c.db.insert(events).values({ at: nowOf(c), type: e.type, subjectId: e.subjectId ?? null, conceptId: e.conceptId ?? null, sessionId: e.sessionId ?? null, payload: e.payload ?? {} });
}

export async function masteryOf(db: Database, conceptId: string): Promise<ConceptMastery> {
  const [r] = await db.select().from(masteryStates).where(eq(masteryStates.conceptId, conceptId)).limit(1);
  return r ? toMastery(r) : newMastery(conceptId, policy());
}

export async function objectiveConcept(db: Database, objectiveId: string) {
  const [o] = await db.select().from(objectives).where(eq(objectives.id, objectiveId)).limit(1);
  return o ?? null;
}
