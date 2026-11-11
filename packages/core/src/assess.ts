/**
 * Assessment that measures rather than teaches: the adaptive placement test (E13), exams drawn
 * from the reserved bank (E25) and the queue of rubric grades for open answers.
 */
import { gradeOpen, AiError } from "@aprende/ai";
import { and, asc, attempts, concepts, eq, examItems, exams, gradingResults, inArray, isNull, items, masteryStates, reviewLogs, sessionItems, sessions, sql, subjects, type Database } from "@aprende/db";
import { calibration, diagnosticResult, nextConcept, recordAnswer, startDiagnostic, type DiagnosticState } from "@aprende/learning";
import { nowOf, UserError, type Ctx } from "./context";
import { answer, pickItem, type AnswerInput, type Feedback } from "./session";
import { finalizeGrade, recordEvent } from "./state";
import { getGraph } from "./subjects";

/* ------------------------------- diagnostic ------------------------------ */

export async function startPlacement(c: Ctx, subjectId: string, maxQuestions?: number) {
  const graph = await getGraph(c.db, subjectId);
  if (!graph.concepts.length) throw new UserError("La materia no tiene conceptos todavía");
  const diag = startDiagnostic(graph.concepts, { maxQuestions });
  const [s] = await c.db.insert(sessions).values({ subjectId, kind: "diagnostic", startedAt: nowOf(c), summary: { diag } }).returning({ id: sessions.id });
  return s!.id;
}

async function loadPlacement(db: Database, sessionId: string) {
  const [s] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  if (!s || s.kind !== "diagnostic" || !s.subjectId) throw new UserError("Diagnóstico desconocido");
  return { session: s, diag: (s.summary as { diag: DiagnosticState }).diag, subjectId: s.subjectId };
}

/** Next placement question, or null when nothing more would change the picture. */
export async function nextPlacementStep(c: Ctx, sessionId: string): Promise<{ sessionItemId: string; conceptId: string; item: { id: string; type: string; payload: unknown }; asked: number; max: number } | null> {
  const { diag, subjectId } = await loadPlacement(c.db, sessionId);
  const graph = await getGraph(c.db, subjectId);
  let state = diag;
  for (;;) {
    const conceptId = nextConcept(graph.concepts, state);
    if (!conceptId) return null;
    const objectives = graph.objectives.filter((o) => o.conceptId === conceptId);
    let item = null;
    for (const o of objectives) if ((item = await pickItem(c.db, o.id, "diagnostic"))) break;
    if (!item) {
      // Nothing to ask about this concept yet: leave it undecided and try another.
      state = { ...state, asked: [...state.asked, conceptId], maxQuestions: state.maxQuestions + 1 };
      await c.db.update(sessions).set({ summary: { diag: state } }).where(eq(sessions.id, sessionId));
      continue;
    }
    const [{ last } = { last: -1 }] = await c.db.select({ last: sql<number>`coalesce(max(${sessionItems.position}), -1)::int` }).from(sessionItems).where(eq(sessionItems.sessionId, sessionId));
    const [si] = await c.db.insert(sessionItems).values({ sessionId, position: last + 1, kind: "diagnostic", subjectId, conceptId, objectiveId: item.objectiveId, itemId: item.id, reason: "diagnostic", detail: { evidence: ["E13"] } }).returning({ id: sessionItems.id });
    return { sessionItemId: si!.id, conceptId, item: { id: item.id, type: item.type, payload: item.payload }, asked: state.asked.length, max: state.maxQuestions };
  }
}

export async function answerPlacement(c: Ctx, sessionId: string, input: AnswerInput): Promise<Feedback> {
  const { diag, subjectId } = await loadPlacement(c.db, sessionId);
  const [si] = await c.db.select().from(sessionItems).where(eq(sessionItems.id, input.sessionItemId)).limit(1);
  if (!si || si.sessionId !== sessionId) throw new UserError("Paso desconocido");
  const fb = await answer(c, { ...input, hintsUsed: 0, solutionRevealed: false });
  const graph = await getGraph(c.db, subjectId);
  const correct = fb.grade.status === "graded" && fb.grade.correct;
  await c.db.update(sessions).set({ summary: { diag: recordAnswer(graph.concepts, diag, si.conceptId, correct) } }).where(eq(sessions.id, sessionId));
  return fb;
}

/**
 * Turn the placement into priors. Concepts answered right were proven by their attempt; concepts
 * only inferred as known get a high prior but still need their own check before unlocking others.
 */
export async function finishPlacement(c: Ctx, sessionId: string) {
  const { diag, session } = await loadPlacement(c.db, sessionId);
  const result = diagnosticResult(diag);
  const asked = await c.db.select({ conceptId: sessionItems.conceptId, status: sessionItems.status }).from(sessionItems).where(eq(sessionItems.sessionId, sessionId));
  const answered = new Set(asked.filter((a) => a.status === "done").map((a) => a.conceptId));
  for (const [conceptId, p] of Object.entries(result.priors)) {
    if (p > 0.25 && p < 0.75 && !answered.has(conceptId)) continue;
    await recordEvent(c, { type: "prior_set", conceptId, pKnown: p, sessionId });
  }
  await c.db.update(sessions).set({ endedAt: nowOf(c), summary: { ...(session.summary as object), result } }).where(eq(sessions.id, sessionId));
  return result;
}

/* ---------------------------------- exams -------------------------------- */

/**
 * An exam uses only reserved items the learner has never seen, over concepts already studied,
 * with no hints and no solution. It is the honest number: retention and transfer, not familiarity.
 */
export async function createExam(c: Ctx, subjectId: string, opts: { size?: number; title?: string } = {}) {
  const size = opts.size ?? 15;
  const studied = await c.db.select().from(masteryStates).where(and(eq(masteryStates.subjectId, subjectId), sql`${masteryStates.attempts} > 0`));
  if (!studied.length) throw new UserError("Todavía no has estudiado nada que examinar");
  const conceptIds = studied.map((s) => s.conceptId);
  const pool = await c.db
    .select({ item: items })
    .from(items)
    .leftJoin(attempts, eq(attempts.itemId, items.id))
    .where(and(eq(items.subjectId, subjectId), eq(items.pool, "reserved"), eq(items.status, "verified"), inArray(items.conceptId, conceptIds), isNull(attempts.id)));
  if (!pool.length) throw new UserError("No quedan preguntas reservadas sin usar para un examen");
  // Round-robin over concepts so the exam covers the syllabus instead of one corner of it.
  const byConcept = new Map<string, (typeof items.$inferSelect)[]>();
  for (const { item } of pool) byConcept.set(item.conceptId, [...(byConcept.get(item.conceptId) ?? []), item]);
  const picked: (typeof items.$inferSelect)[] = [];
  const queues = [...byConcept.values()].map((q) => q.sort((a, b) => a.id.localeCompare(b.id)));
  while (picked.length < size && queues.some((q) => q.length)) for (const q of queues) if (q.length && picked.length < size) picked.push(q.shift()!);

  const now = nowOf(c);
  const [s] = await c.db.insert(sessions).values({ subjectId, kind: "exam", startedAt: now }).returning({ id: sessions.id });
  const [exam] = await c.db.insert(exams).values({ subjectId, title: opts.title ?? `Examen del ${now.toISOString().slice(0, 10)}`, sessionId: s!.id }).returning({ id: exams.id });
  await c.db.insert(examItems).values(picked.map((it, i) => ({ examId: exam!.id, itemId: it.id, position: i })));
  await c.db.insert(sessionItems).values(picked.map((it, i) => ({ sessionId: s!.id, position: i, kind: "exam" as const, subjectId, conceptId: it.conceptId, objectiveId: it.objectiveId, itemId: it.id, reason: "exam", detail: { evidence: ["E25"] } })));
  return { examId: exam!.id, sessionId: s!.id, questions: picked.length };
}

export async function finishExam(c: Ctx, examId: string) {
  const [exam] = await c.db.select().from(exams).where(eq(exams.id, examId)).limit(1);
  if (!exam?.sessionId) throw new UserError("Examen desconocido");
  const steps = await c.db.select().from(sessionItems).where(eq(sessionItems.sessionId, exam.sessionId)).orderBy(asc(sessionItems.position));
  const ids = steps.flatMap((s) => (s.attemptId ? [s.attemptId] : []));
  const rows = ids.length ? await c.db.select().from(attempts).where(inArray(attempts.id, ids)) : [];
  const late = ids.length ? await c.db.select().from(gradingResults).where(inArray(gradingResults.attemptId, ids)) : [];
  const final = rows.map((r) => {
    const g = late.find((x) => x.attemptId === r.id);
    return { ...r, score: r.score ?? g?.score ?? null, correct: r.correct ?? g?.correct ?? null };
  });
  const graded = final.filter((r) => r.score != null);
  const names = new Map((await c.db.select({ id: concepts.id, title: concepts.title }).from(concepts).where(eq(concepts.subjectId, exam.subjectId))).map((x) => [x.id, x.title]));
  const perConcept = [...new Set(graded.map((r) => r.conceptId))].map((id) => {
    const list = graded.filter((r) => r.conceptId === id);
    return { conceptId: id, title: names.get(id) ?? "", questions: list.length, score: list.reduce((t, r) => t + (r.score ?? 0), 0) / list.length };
  });
  // What the scheduler expected for these objectives at exam time, against what happened.
  const logs = ids.length ? await c.db.select().from(reviewLogs).where(inArray(reviewLogs.attemptId, ids)) : [];
  const predicted = logs.filter((l) => l.predicted != null).map((l) => l.predicted!);
  const score = graded.length ? graded.reduce((t, r) => t + (r.score ?? 0), 0) / graded.length : null;
  const report = {
    questions: steps.length,
    answered: rows.length,
    pendingGrades: final.length - graded.length,
    score,
    perConcept: perConcept.sort((a, b) => a.score - b.score),
    transfer: (() => {
      const t = graded.filter((r) => r.transfer);
      return t.length ? { questions: t.length, score: t.reduce((s, r) => s + (r.score ?? 0), 0) / t.length } : null;
    })(),
    predictedRetention: predicted.length ? predicted.reduce((a, b) => a + b, 0) / predicted.length : null,
    calibration: calibration(graded.map((r) => ({ confidence: r.confidence, correct: r.correct ?? false }))),
  };
  await c.db.update(sessionItems).set({ status: "skipped" }).where(and(eq(sessionItems.sessionId, exam.sessionId), eq(sessionItems.status, "pending")));
  await c.db.update(sessions).set({ endedAt: nowOf(c) }).where(eq(sessions.id, exam.sessionId));
  await c.db.update(exams).set({ status: "done", finishedAt: nowOf(c), score, report }).where(eq(exams.id, examId));
  return report;
}

/* ------------------------------ open answers ----------------------------- */

export async function pendingGrades(db: Database, limit = 50) {
  return db
    .select({ attempt: attempts, item: items })
    .from(attempts)
    .innerJoin(items, eq(items.id, attempts.itemId))
    .leftJoin(gradingResults, eq(gradingResults.attemptId, attempts.id))
    .where(and(isNull(attempts.score), isNull(gradingResults.id)))
    .orderBy(asc(attempts.at))
    .limit(limit);
}

/** Grade one open answer with its frozen rubric. Returns false when the model is unavailable: it stays queued. */
export async function gradePendingAttempt(c: Ctx, attemptId: string): Promise<boolean> {
  const [row] = await c.db.select({ attempt: attempts, item: items }).from(attempts).innerJoin(items, eq(items.id, attempts.itemId)).where(eq(attempts.id, attemptId)).limit(1);
  if (!row || row.attempt.score != null) return true;
  const [done] = await c.db.select({ id: gradingResults.id }).from(gradingResults).where(eq(gradingResults.attemptId, attemptId)).limit(1);
  if (done) return true;
  const [subject] = await c.db.select().from(subjects).where(eq(subjects.id, row.attempt.subjectId)).limit(1);
  const payload = row.item.payload as { prompt: string };
  const key = row.item.key as { rubric?: { id: string; criterion: string; weight: number }[] | string; modelAnswer?: string; accepted?: string[] };
  const answerText = (row.attempt.response as { text?: string }).text ?? "";
  // Short answers that matched no accepted form are judged against a one-criterion rubric.
  const rubric = Array.isArray(key.rubric) ? key.rubric : [{ id: "equivalente", criterion: key.rubric || `Equivale a: ${(key.accepted ?? []).join(" / ")}`, weight: 1 }];
  try {
    const g = await gradeOpen(c, { prompt: payload.prompt, rubric, modelAnswer: key.modelAnswer ?? (key.accepted ?? []).join(" / "), answer: answerText, language: subject?.language ?? "es" });
    await finalizeGrade(c, attemptId, { score: g.score, correct: g.correct, criteria: g.criteria, feedback: g.feedback, misconception: g.misconception, model: g.model, promptVersion: g.promptVersion });
    return true;
  } catch (e) {
    if (e instanceof AiError && (e.code === "rate_limit" || e.code === "quota" || e.code === "overloaded" || e.code === "auth")) return false;
    throw e;
  }
}

export async function gradeAllPending(c: Ctx, limit = 20) {
  let graded = 0;
  for (const p of await pendingGrades(c.db, limit)) {
    if (!(await gradePendingAttempt(c, p.attempt.id))) return { graded, stopped: true };
    graded += 1;
  }
  return { graded, stopped: false };
}

export async function gradeFor(db: Database, attemptId: string) {
  const [g] = await db.select().from(gradingResults).where(eq(gradingResults.attemptId, attemptId)).orderBy(sql`${gradingResults.createdAt} desc`).limit(1);
  return g ?? null;
}
