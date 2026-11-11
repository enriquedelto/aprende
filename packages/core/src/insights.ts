/**
 * What the learner sees about their own progress, and the report that asks whether the system
 * is working for them: predicted against real retention, calibration, time to mastery (E11, E25).
 */
import { and, asc, attempts, concepts, contentReports, desc, eq, exams, goals, gte, inArray, items, itemStats, masteryStates, memoryStates, misconceptions, reviewLogs, sessions, sql, studyPlans, type Database } from "@aprende/db";
import { calibration, forecastLoad, isUnlocked, planStudy, retentionReport, STAGE_ORDER, stageAtLeast, type Stage } from "@aprende/learning";
import { nowOf, type Ctx } from "./context";
import { loadState } from "./state";
import { getGraph } from "./subjects";

export async function dashboard(c: Ctx, subjectId: string) {
  const now = nowOf(c);
  const [graph, state, mem, open, reports] = await Promise.all([
    getGraph(c.db, subjectId),
    loadState(c.db, subjectId),
    c.db.select().from(memoryStates).where(eq(memoryStates.subjectId, subjectId)),
    c.db.select().from(misconceptions).where(and(eq(misconceptions.subjectId, subjectId), eq(misconceptions.status, "open"))).orderBy(desc(misconceptions.count)),
    c.db.select({ n: sql<number>`count(*)::int` }).from(contentReports).where(eq(contentReports.status, "open")),
  ]);
  const stages = Object.fromEntries(STAGE_ORDER.map((s) => [s, 0])) as Record<Stage, number>;
  const map = graph.concepts.map((cn) => {
    const m = state.mastery.get(cn.id);
    const stage: Stage = m?.stage ?? "unseen";
    stages[stage] += 1;
    return { id: cn.id, title: cn.title, moduleId: cn.moduleId, prerequisites: cn.prerequisites, stage, skipped: m?.skipped ?? false, pKnown: m?.pKnown ?? null, attempts: m?.attempts ?? 0, unlocked: isUnlocked(cn, state.mastery) };
  });
  const weak = map
    .filter((m) => m.attempts >= 3 && m.pKnown != null && m.pKnown < 0.6 && !m.skipped)
    .sort((a, b) => (a.pKnown ?? 0) - (b.pKnown ?? 0))
    .slice(0, 5);
  const total = map.length || 1;
  return {
    concepts: map,
    stages,
    progress: {
      started: map.filter((m) => m.stage !== "unseen").length / total,
      demonstrated: map.filter((m) => stageAtLeast(m.stage, "demonstrated")).length / total,
      retained: map.filter((m) => stageAtLeast(m.stage, "retained")).length / total,
    },
    due: mem.filter((m) => m.dueAt.getTime() <= now.getTime()).length,
    scheduled: mem.length,
    forecast: forecastLoad(mem.map((m) => m.dueAt), now, 14),
    weak,
    misconceptions: open,
    openReports: reports[0]?.n ?? 0,
    ability: state.ability.get(subjectId)?.theta ?? 0,
  };
}

/** "Is it working?" Each number is a comparison the learner can check, not a score to chase. */
export async function effectivenessReport(c: Ctx, subjectId: string, days = 90) {
  const since = new Date(nowOf(c).getTime() - days * 86_400_000);
  const rows = await c.db.select().from(attempts).where(and(eq(attempts.subjectId, subjectId), gte(attempts.at, since))).orderBy(asc(attempts.at));
  const graded = rows.filter((r) => r.score != null);
  const ids = graded.map((r) => r.id);
  const logs = ids.length ? await c.db.select().from(reviewLogs).where(inArray(reviewLogs.attemptId, ids)) : [];
  const correctOf = new Map(graded.map((r) => [r.id, r.correct ?? false]));
  // Only real reviews: a prediction exists once the objective has been seen before.
  const reviews = logs.filter((l) => l.predicted != null).map((l) => ({ predicted: l.predicted!, recalled: correctOf.get(l.attemptId) ?? false }));

  const mastery = await c.db.select().from(masteryStates).where(eq(masteryStates.subjectId, subjectId));
  const firstAttempt = new Map<string, Date>();
  for (const r of rows) if (!firstAttempt.has(r.conceptId)) firstAttempt.set(r.conceptId, r.at);
  const daysToMastery = mastery.filter((m) => m.checkPassedAt && firstAttempt.has(m.conceptId)).map((m) => (m.checkPassedAt!.getTime() - firstAttempt.get(m.conceptId)!.getTime()) / 86_400_000);

  const flagged = await c.db.select({ n: sql<number>`count(*)::int` }).from(itemStats).innerJoin(items, eq(items.id, itemStats.itemId)).where(and(eq(items.subjectId, subjectId), eq(itemStats.flagged, true)));
  const lastExams = await c.db.select().from(exams).where(and(eq(exams.subjectId, subjectId), eq(exams.status, "done"))).orderBy(desc(exams.finishedAt)).limit(5);
  const practice = graded.filter((r) => r.context !== "exam");
  const half = Math.floor(graded.length / 2);

  return {
    days,
    attempts: graded.length,
    retention: retentionReport(reviews),
    calibration: calibration(graded.map((r) => ({ confidence: r.confidence, correct: r.correct ?? false }))),
    /** Is the gap between confidence and accuracy shrinking? */
    calibrationTrend: { firstHalf: calibration(graded.slice(0, half).map((r) => ({ confidence: r.confidence, correct: r.correct ?? false }))).overconfidence, secondHalf: calibration(graded.slice(half).map((r) => ({ confidence: r.confidence, correct: r.correct ?? false }))).overconfidence },
    medianDaysToMastery: daysToMastery.length ? daysToMastery.sort((a, b) => a - b)[Math.floor(daysToMastery.length / 2)]! : null,
    helpRate: practice.length ? practice.filter((r) => r.hintsUsed > 0 || r.solutionRevealed).length / practice.length : null,
    practiceAccuracy: practice.length ? practice.filter((r) => r.correct).length / practice.length : null,
    /** Practice accuracy well above exam score means practice feels better than it is. */
    exams: lastExams.map((e) => ({ id: e.id, title: e.title, finishedAt: e.finishedAt, score: e.score })),
    flaggedItems: flagged[0]?.n ?? 0,
    /** With one learner, model parameters are defaults or lightly fitted; the numbers above are descriptive. */
    caveat: reviews.length < 100 ? "Con menos de 100 repasos estas cifras son orientativas." : null,
  };
}

/** The plan to the deadline, from what is left to introduce. */
export async function studyPlan(c: Ctx, subjectId: string) {
  const [[plan], graph, mem, [goal]] = await Promise.all([
    c.db.select().from(studyPlans).where(eq(studyPlans.subjectId, subjectId)).limit(1),
    getGraph(c.db, subjectId),
    c.db.select({ id: memoryStates.objectiveId }).from(memoryStates).where(eq(memoryStates.subjectId, subjectId)),
    c.db.select().from(goals).where(eq(goals.subjectId, subjectId)).limit(1),
  ]);
  const introduced = new Set(mem.map((m) => m.id));
  const remainingNew = graph.objectives.filter((o) => !introduced.has(o.id)).length;
  const deadline = plan?.deadline ?? goal?.deadline ?? null;
  const today = nowOf(c);
  const startOfDay = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  return {
    settings: plan ?? null,
    goal: goal ?? null,
    remainingNew,
    totalObjectives: graph.objectives.length,
    plan: planStudy({ today: startOfDay, deadline: deadline ? new Date(`${deadline}T00:00:00Z`) : null, remainingNew, dailyMinutes: plan?.dailyMinutes ?? 20, studyWeekdays: plan?.weekdays ?? [] }),
  };
}

export async function updateStudyPlan(db: Database, subjectId: string, patch: Partial<Pick<typeof studyPlans.$inferInsert, "dailyMinutes" | "weekdays" | "deadline" | "maxNewPerDay" | "whenWhere">>) {
  await db.insert(studyPlans).values({ subjectId, ...patch }).onConflictDoUpdate({ target: studyPlans.subjectId, set: { ...patch, updatedAt: new Date() } });
}

/** Days with study in the last weeks, for a calendar. No streak counter: missing a day is not a failure. */
export async function activity(c: Ctx, days = 56) {
  const since = new Date(nowOf(c).getTime() - days * 86_400_000);
  const rows = await c.db.select({ day: sql<string>`to_char(${attempts.at}, 'YYYY-MM-DD')`, n: sql<number>`count(*)::int` }).from(attempts).where(gte(attempts.at, since)).groupBy(sql`1`).orderBy(sql`1`);
  return rows;
}

export async function weeklySummary(c: Ctx) {
  const now = nowOf(c);
  const since = new Date(now.getTime() - 7 * 86_400_000);
  const rows = await c.db.select().from(attempts).where(gte(attempts.at, since));
  const graded = rows.filter((r) => r.score != null);
  const done = await c.db.select({ n: sql<number>`count(*)::int` }).from(sessions).where(and(gte(sessions.startedAt, since), sql`${sessions.endedAt} is not null`));
  const moved = await c.db.select().from(masteryStates).where(gte(masteryStates.updatedAt, since));
  const titles = new Map((await c.db.select({ id: concepts.id, title: concepts.title }).from(concepts)).map((x) => [x.id, x.title]));
  return {
    from: since.toISOString().slice(0, 10),
    to: now.toISOString().slice(0, 10),
    sessions: done[0]?.n ?? 0,
    answers: rows.length,
    studyDays: new Set(rows.map((r) => r.at.toISOString().slice(0, 10))).size,
    accuracy: graded.length ? graded.filter((r) => r.correct).length / graded.length : null,
    demonstrated: moved.filter((m) => m.checkPassedAt && m.checkPassedAt >= since).map((m) => titles.get(m.conceptId) ?? ""),
    retained: moved.filter((m) => m.spacedPassAt && m.spacedPassAt >= since).map((m) => titles.get(m.conceptId) ?? ""),
    overconfidence: calibration(graded.map((r) => ({ confidence: r.confidence, correct: r.correct ?? false }))).overconfidence,
  };
}
