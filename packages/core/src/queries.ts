/** Read models for the screens that list things. */
import { aiUsage, and, asc, attempts, concepts, contentReports, desc, eq, exams, gradingResults, gte, inArray, items, itemStats, jobRuns, objectives, sql, subjects, type Database } from "@aprende/db";

export async function getSubject(db: Database, subjectId: string) {
  const [s] = await db.select().from(subjects).where(eq(subjects.id, subjectId)).limit(1);
  return s ?? null;
}

export async function getConcept(db: Database, conceptId: string) {
  const [c] = await db.select().from(concepts).where(eq(concepts.id, conceptId)).limit(1);
  if (!c) return null;
  const objs = await db.select().from(objectives).where(eq(objectives.conceptId, conceptId)).orderBy(asc(objectives.position));
  const list = await db.select({ item: items, stats: itemStats }).from(items).leftJoin(itemStats, eq(itemStats.itemId, items.id)).where(eq(items.conceptId, conceptId)).orderBy(asc(items.createdAt));
  return { concept: c, objectives: objs, items: list };
}

/** Open reports and everything in quarantine, with the item so it can be fixed in place. */
export async function reviewQueue(db: Database) {
  const reports = await db.select().from(contentReports).where(eq(contentReports.status, "open")).orderBy(desc(contentReports.createdAt));
  const quarantined = await db
    .select({ item: items, concept: concepts.title, subject: subjects.title })
    .from(items)
    .innerJoin(concepts, eq(concepts.id, items.conceptId))
    .innerJoin(subjects, eq(subjects.id, items.subjectId))
    .where(eq(items.status, "quarantine"))
    .orderBy(desc(items.updatedAt))
    .limit(100);
  const reportedIds = reports.filter((r) => r.targetType === "item").map((r) => r.targetId);
  const reported = reportedIds.length ? await db.select().from(items).where(inArray(items.id, reportedIds)) : [];
  return { reports: reports.map((r) => ({ ...r, item: reported.find((i) => i.id === r.targetId) ?? null })), quarantined: quarantined.filter((q) => !reportedIds.includes(q.item.id)) };
}

/** Open answers already graded by rubric, newest first, with what the grader said. */
export async function recentGrades(db: Database, limit = 20) {
  return db
    .select({ grade: gradingResults, attempt: attempts, item: items })
    .from(gradingResults)
    .innerJoin(attempts, eq(attempts.id, gradingResults.attemptId))
    .innerJoin(items, eq(items.id, attempts.itemId))
    .orderBy(desc(gradingResults.createdAt))
    .limit(limit);
}

export async function aiUsageSummary(db: Database, days = 14) {
  const since = new Date(Date.now() - days * 86_400_000);
  const rows = await db
    .select({ day: sql<string>`to_char(${aiUsage.createdAt}, 'YYYY-MM-DD')`, feature: aiUsage.feature, ok: aiUsage.ok, n: sql<number>`count(*)::int`, tokens: sql<number>`coalesce(sum(${aiUsage.inputTokens} + ${aiUsage.outputTokens}), 0)::int` })
    .from(aiUsage)
    .where(gte(aiUsage.createdAt, since))
    .groupBy(sql`1`, aiUsage.feature, aiUsage.ok)
    .orderBy(sql`1 desc`);
  return rows;
}

export async function recentJobs(db: Database, limit = 15) {
  return db.select().from(jobRuns).orderBy(desc(jobRuns.startedAt)).limit(limit);
}

export async function listExams(db: Database, subjectId: string) {
  return db.select().from(exams).where(eq(exams.subjectId, subjectId)).orderBy(desc(exams.createdAt));
}

export async function getExam(db: Database, examId: string) {
  const [e] = await db.select().from(exams).where(eq(exams.id, examId)).limit(1);
  return e ?? null;
}

/** How many unused reserved items remain: what is left to build exams from. */
export async function reservedLeft(db: Database, subjectId: string) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(items)
    .where(and(eq(items.subjectId, subjectId), eq(items.pool, "reserved"), eq(items.status, "verified"), sql`not exists (select 1 from ${attempts} where ${attempts.itemId} = ${items.id})`));
  return r?.n ?? 0;
}
