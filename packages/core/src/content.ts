/**
 * Content: generating the lesson and items of a concept (with blind verification and the split
 * between practice and reserved banks), the learner's own cards, and reports of wrong content.
 */
import { generateItems, generateLesson, PROMPT_VERSIONS, verifyItem, type ValidItem } from "@aprende/ai";
import { and, asc, citations, concepts, contentReports, eq, inArray, itemFamilies, items, lessons, lessonVersions, objectives, sql, subjects, type Database, type LessonBlock } from "@aprende/db";
import { checkItem } from "@aprende/items";
import { getSetting, nowOf, UserError, type Ctx } from "./context";
import { getGraph } from "./subjects";

/** Passages retrieved for a concept; set by the ingest package when the subject has sources. */
export type SourceLookup = (subjectId: string, query: string) => Promise<{ text: string; chunkId: string; sourceId: string }[]>;

export interface GenerateOptions {
  lookup?: SourceLookup;
  /** Skip the second pass (tests, or when the budget is short). */
  verify?: boolean;
}

/**
 * Split variants between the practice bank and the reserved bank. Each family keeps most variants
 * for practice and sets some aside; transfer items always stay available as probes.
 */
export function assignPools<T extends { family: string; transfer: boolean }>(list: T[], reservedShare: number): (T & { pool: "practice" | "reserved" })[] {
  const byFamily = new Map<string, T[]>();
  for (const it of list) byFamily.set(it.family, [...(byFamily.get(it.family) ?? []), it]);
  const out: (T & { pool: "practice" | "reserved" })[] = [];
  for (const variants of byFamily.values()) {
    const plain = variants.filter((v) => !v.transfer);
    // A family needs at least two practice variants before one can be spared.
    const reserve = plain.length >= 3 ? Math.max(1, Math.round(plain.length * reservedShare)) : 0;
    plain.forEach((v, i) => out.push({ ...v, pool: i >= plain.length - reserve ? "reserved" : "practice" }));
    for (const v of variants.filter((x) => x.transfer)) out.push({ ...v, pool: "practice" });
  }
  return out;
}

/** Parallel AI calls allowed at once (AI_CONCURRENCY, default 3): each one is a client process. */
export const aiConcurrency = () => Math.max(1, Math.min(8, Number(process.env.AI_CONCURRENCY ?? 3) || 3));

/** Map with at most `limit` promises running; results keep the input order. Rejects on the first error. */
export async function mapLimit<T, R>(list: T[], limit: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await fn(list[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

/** Models often wrap Mermaid in a ```mermaid fence, which Mermaid does not accept. */
export const stripFence = (s: string) =>
  s
    .trim()
    .replace(/^```\s*(mermaid)?\s*\n?/i, "")
    .replace(/\n?```\s*$/, "")
    .trim();

function toBlocks(draft: { prequestion: string; blocks: { type: string; title: string; body: string; steps: string[] }[] }, objectiveIds: string[]): LessonBlock[] {
  const blocks: LessonBlock[] = [{ type: "prequestion", text: draft.prequestion }];
  for (const b of draft.blocks) {
    if (b.type === "text") blocks.push({ type: "text", markdown: b.title ? `### ${b.title}\n\n${b.body}` : b.body });
    else if (b.type === "example") blocks.push({ type: "example", title: b.title, markdown: b.body });
    else if (b.type === "worked" && b.steps.length) blocks.push({ type: "worked", title: b.title, steps: b.steps });
    else if (b.type === "diagram" && b.body.trim()) blocks.push({ type: "diagram", mermaid: stripFence(b.body), caption: b.title });
  }
  // Every lesson ends with retrieval of what it taught (E01).
  for (const id of objectiveIds) blocks.push({ type: "retrieval", objectiveId: id });
  return blocks;
}

export interface GenerationReport {
  conceptId: string;
  lesson: boolean;
  items: { stored: number; verified: number; quarantined: number; rejected: number; reserved: number };
  skipped: boolean;
}

/** Idempotent: a concept that already has a lesson and verified items is left alone. */
export async function generateConceptContent(c: Ctx, conceptId: string, opts: GenerateOptions = {}): Promise<GenerationReport> {
  const [concept] = await c.db.select().from(concepts).where(eq(concepts.id, conceptId)).limit(1);
  if (!concept) throw new UserError("Concepto desconocido");
  const [subject] = await c.db.select().from(subjects).where(eq(subjects.id, concept.subjectId)).limit(1);
  const objs = await c.db.select().from(objectives).where(eq(objectives.conceptId, conceptId)).orderBy(asc(objectives.position));
  const report: GenerationReport = { conceptId, lesson: false, items: { stored: 0, verified: 0, quarantined: 0, rejected: 0, reserved: 0 }, skipped: false };
  if (!objs.length) return { ...report, skipped: true };

  const [existingLesson] = await c.db.select({ id: lessons.id }).from(lessons).where(eq(lessons.conceptId, conceptId)).limit(1);
  const [existingItems] = await c.db.select({ n: sql<number>`count(*)::int` }).from(items).where(and(eq(items.conceptId, conceptId), eq(items.origin, "generated")));
  if (existingLesson && (existingItems?.n ?? 0) > 0) return { ...report, skipped: true };

  const passages = opts.lookup ? await opts.lookup(concept.subjectId, `${concept.title}. ${concept.summary}`) : [];
  const sources = passages.map((p) => p.text);
  const graph = await getGraph(c.db, concept.subjectId);
  const prereqIds = graph.concepts.find((x) => x.id === conceptId)?.prerequisites ?? [];
  const prerequisites = graph.concepts.filter((x) => prereqIds.includes(x.id)).map((x) => x.title);
  const language = subject?.language ?? "es";

  // The lesson and the items do not depend on each other: ask for both at once. If one fails, the
  // other is not lost: every AI result is cached by input, so the retry gets it back for free.
  const needItems = (existingItems?.n ?? 0) === 0;
  const [perObjective, reservedShare] = needItems ? await Promise.all([getSetting(c.db, "content.itemsPerObjective"), getSetting(c.db, "content.reservedShare")]) : [0, 0];
  const [lessonOut, gen] = await Promise.all([
    existingLesson ? null : generateLesson(c, { concept: concept.title, summary: concept.summary, objectives: objs.map((o) => o.statement), prerequisites, language, sources }),
    needItems ? generateItems(c, { concept: concept.title, summary: concept.summary, objectives: objs.map((o) => ({ statement: o.statement, bloom: o.bloom })), language, perObjective, sources }) : null,
  ]);

  if (lessonOut) {
    const { lesson, runId } = lessonOut;
    const [l] = await c.db.insert(lessons).values({ conceptId, title: lesson.title }).returning({ id: lessons.id });
    const [v] = await c.db.insert(lessonVersions).values({ lessonId: l!.id, version: 1, blocks: toBlocks(lesson, objs.map((o) => o.id)), promptVersion: PROMPT_VERSIONS.lesson, runId }).returning({ id: lessonVersions.id });
    if (passages.length) await c.db.insert(citations).values(passages.map((p) => ({ targetType: "lesson_version" as const, targetId: v!.id, sourceId: p.sourceId, chunkId: p.chunkId, quote: p.text.slice(0, 280) })));
    report.lesson = true;
  }

  if (gen) {
    report.items.rejected = gen.rejected.length;
    const pooled = assignPools<ValidItem>(gen.items, reservedShare);
    // Blind second passes are independent: a few at a time (each is a client process on the server).
    const verdicts = opts.verify === false ? pooled.map(() => ({ status: "verified" as const, note: "Sin segunda pasada" })) : await mapLimit(pooled, aiConcurrency(), (it) => verifyItem(c, it));
    const familyIds = new Map<string, string>();
    for (const [i, it] of pooled.entries()) {
      const objective = objs[it.objectiveIndex]!;
      const familyKey = `${objective.id}:${it.family}`;
      if (!familyIds.has(familyKey)) {
        const [f] = await c.db.insert(itemFamilies).values({ objectiveId: objective.id, description: it.family }).returning({ id: itemFamilies.id });
        familyIds.set(familyKey, f!.id);
      }
      const verdict = verdicts[i]!;
      const [row] = await c.db
        .insert(items)
        .values({
          subjectId: concept.subjectId,
          conceptId,
          objectiveId: objective.id,
          familyId: familyIds.get(familyKey)!,
          type: it.type,
          payload: it.payload as object,
          key: it.key as object,
          hints: it.hints,
          explanation: it.explanation,
          bloom: it.bloom,
          difficultyPrior: it.difficulty,
          status: verdict.status,
          pool: it.pool,
          transfer: it.transfer,
          origin: "generated",
          promptVersion: PROMPT_VERSIONS.items,
          runId: gen.runId,
          verifyNote: verdict.note,
        })
        .returning({ id: items.id });
      report.items.stored += 1;
      if (verdict.status === "verified") report.items.verified += 1;
      else report.items.quarantined += 1;
      if (it.pool === "reserved" && verdict.status === "verified") report.items.reserved += 1;
      if (passages.length) await c.db.insert(citations).values({ targetType: "item", targetId: row!.id, sourceId: passages[0]!.sourceId, chunkId: passages[0]!.chunkId, quote: passages[0]!.text.slice(0, 280) });
    }
  }
  return report;
}

/** Concepts of a subject that still lack content, nearest in the curriculum first. */
export async function conceptsNeedingContent(db: Database, subjectId: string): Promise<string[]> {
  const graph = await getGraph(db, subjectId);
  if (!graph.concepts.length) return [];
  const ids = graph.concepts.map((c) => c.id);
  const [withLesson, withItems] = await Promise.all([
    db.select({ id: lessons.conceptId }).from(lessons).where(inArray(lessons.conceptId, ids)),
    db.selectDistinct({ id: items.conceptId }).from(items).where(and(inArray(items.conceptId, ids), eq(items.status, "verified"))),
  ]);
  const done = new Set(withLesson.map((r) => r.id).filter((id) => withItems.some((i) => i.id === id)));
  return graph.concepts.filter((c) => !done.has(c.id)).map((c) => c.id);
}

/* ------------------------------ own material ----------------------------- */

export interface UserCardInput {
  objectiveId: string;
  type: string;
  payload: unknown;
  key: unknown;
  hints?: string[];
  explanation?: string;
}

/** The learner's own question. It is trusted (no blind verification) but must still be structurally valid. */
export async function addUserItem(db: Database, input: UserCardInput): Promise<string> {
  const [o] = await db.select({ id: objectives.id, conceptId: objectives.conceptId, subjectId: concepts.subjectId }).from(objectives).innerJoin(concepts, eq(concepts.id, objectives.conceptId)).where(eq(objectives.id, input.objectiveId)).limit(1);
  if (!o) throw new UserError("Objetivo desconocido");
  const check = checkItem(input.type, input.payload, input.key);
  if (!check.ok) throw new UserError(`La pregunta no es válida: ${check.problems.join("; ")}`);
  const [row] = await db
    .insert(items)
    .values({ subjectId: o.subjectId, conceptId: o.conceptId, objectiveId: o.id, type: input.type, payload: check.payload as object, key: check.key as object, hints: input.hints ?? [], explanation: input.explanation ?? "", status: "verified", pool: "practice", origin: "user" })
    .returning({ id: items.id });
  return row!.id;
}

/** Quick flashcard: a front and a back become a short-answer item on a new objective. */
export async function addFlashcard(db: Database, conceptId: string, front: string, back: string): Promise<string> {
  if (!front.trim() || !back.trim()) throw new UserError("La tarjeta necesita pregunta y respuesta");
  const existing = await db.select({ position: objectives.position }).from(objectives).where(eq(objectives.conceptId, conceptId));
  const [o] = await db.insert(objectives).values({ conceptId, statement: front.trim(), bloom: "remember", position: existing.reduce((m, x) => Math.max(m, x.position + 1), 0) }).returning({ id: objectives.id });
  return addUserItem(db, { objectiveId: o!.id, type: "short", payload: { prompt: front.trim() }, key: { accepted: [back.trim()] }, explanation: back.trim() });
}

/* --------------------------------- reports -------------------------------- */

/** "This is wrong": an item goes to quarantine at once so it stops being asked (E26). */
export async function reportContent(c: Ctx, target: { type: "item" | "lesson_version" | "concept"; id: string }, note: string) {
  const [r] = await c.db.insert(contentReports).values({ targetType: target.type, targetId: target.id, note, origin: "user" }).returning({ id: contentReports.id });
  if (target.type === "item") await c.db.update(items).set({ status: "quarantine", verifyNote: `Señalada por el alumno: ${note}`.slice(0, 500) }).where(eq(items.id, target.id));
  return r!.id;
}

export async function resolveReport(c: Ctx, reportId: string, action: "restore" | "retire" | "dismiss", resolution = "") {
  const [r] = await c.db.select().from(contentReports).where(eq(contentReports.id, reportId)).limit(1);
  if (!r) throw new UserError("Aviso desconocido");
  if (r.targetType === "item") {
    if (action === "retire") await c.db.update(items).set({ status: "retired" }).where(eq(items.id, r.targetId));
    else await c.db.update(items).set({ status: "verified", verifyNote: `Revisada: ${resolution}`.slice(0, 500) }).where(eq(items.id, r.targetId));
  }
  await c.db.update(contentReports).set({ status: action === "dismiss" ? "dismissed" : "fixed", resolution, resolvedAt: nowOf(c) }).where(eq(contentReports.id, reportId));
}

/** Approve or retire an item after looking at it. */
export async function setItemStatus(db: Database, itemId: string, status: "verified" | "retired", note: string) {
  await db.update(items).set({ status, verifyNote: note.slice(0, 500) }).where(eq(items.id, itemId));
}

/** Correct an item by hand; it must stay structurally valid. */
export async function editItem(db: Database, itemId: string, patch: { payload?: unknown; key?: unknown; hints?: string[]; explanation?: string }) {
  const [it] = await db.select().from(items).where(eq(items.id, itemId)).limit(1);
  if (!it) throw new UserError("Pregunta desconocida");
  const check = checkItem(it.type, patch.payload ?? it.payload, patch.key ?? it.key);
  if (!check.ok) throw new UserError(`La pregunta no es válida: ${check.problems.join("; ")}`);
  await db.update(items).set({ payload: check.payload as object, key: check.key as object, ...(patch.hints ? { hints: patch.hints } : {}), ...(patch.explanation != null ? { explanation: patch.explanation } : {}), status: "verified", verifyNote: "Editada a mano" }).where(eq(items.id, itemId));
}

export async function getLesson(db: Database, conceptId: string) {
  const [l] = await db.select().from(lessons).where(eq(lessons.conceptId, conceptId)).limit(1);
  if (!l) return null;
  const [v] = await db.select().from(lessonVersions).where(and(eq(lessonVersions.lessonId, l.id), eq(lessonVersions.active, true))).orderBy(sql`${lessonVersions.version} desc`).limit(1);
  return v ? { id: l.id, versionId: v.id, title: l.title, blocks: v.blocks } : null;
}
