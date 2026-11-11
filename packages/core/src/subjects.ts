/** Subjects and their concept map: creating from a generated map, reading the graph, editing it. */
import { generateConceptMap, type ConceptMap, type ConceptMapInput } from "@aprende/ai";
import { and, asc, conceptEdges, concepts, eq, goals, inArray, modules, newId, objectives, studyPlans, subjects, type Database } from "@aprende/db";
import type { ConceptNode, ObjectiveInfo } from "@aprende/learning";
import { getSetting, UserError, type Ctx } from "./context";

export interface NewSubject {
  origin: "topic" | "sources" | "anki" | "manual";
  language: string;
  depth: "simple" | "standard" | "deep";
  goal?: { statement: string; deadline?: string | null };
}

/** Store a concept map as a subject. Keys in the map only express edges; real ids are generated here. */
export async function createSubjectFromMap(db: Database, map: ConceptMap, opts: NewSubject): Promise<string> {
  const subjectId = newId();
  const idOf = new Map<string, string>();
  for (const m of map.modules) for (const c of m.concepts) idOf.set(c.key, newId());

  // Read settings before opening the transaction: a second query on another connection would wait on it.
  const dailyMinutes = await getSetting(db, "session.dailyMinutes");
  const maxNewPerDay = await getSetting(db, "session.maxNew");

  await db.transaction(async (tx) => {
    await tx.insert(subjects).values({ id: subjectId, title: map.title, description: map.description, language: opts.language, depth: opts.depth, origin: opts.origin });
    let position = 0;
    for (const [mi, m] of map.modules.entries()) {
      const moduleId = newId();
      await tx.insert(modules).values({ id: moduleId, subjectId, title: m.title, position: mi });
      for (const c of m.concepts) {
        const conceptId = idOf.get(c.key)!;
        await tx.insert(concepts).values({ id: conceptId, subjectId, moduleId, title: c.title, summary: c.summary, position: position++ });
        await tx.insert(objectives).values(c.objectives.map((o, i) => ({ conceptId, statement: o.statement, bloom: o.bloom, position: i })));
      }
    }
    const edges: (typeof conceptEdges.$inferInsert)[] = [];
    for (const m of map.modules)
      for (const c of m.concepts) {
        for (const p of c.prerequisites) if (idOf.has(p)) edges.push({ fromId: idOf.get(p)!, toId: idOf.get(c.key)!, kind: "prerequisite" });
        for (const x of c.confusableWith) if (idOf.has(x)) edges.push({ fromId: idOf.get(c.key)!, toId: idOf.get(x)!, kind: "confusable" });
      }
    if (edges.length) await tx.insert(conceptEdges).values(edges).onConflictDoNothing();
    await tx.insert(studyPlans).values({ subjectId, dailyMinutes, maxNewPerDay, deadline: opts.goal?.deadline ?? null });
    if (opts.goal?.statement) await tx.insert(goals).values({ subjectId, statement: opts.goal.statement, deadline: opts.goal.deadline ?? null });
  });
  return subjectId;
}

export async function createSubjectFromTopic(c: Ctx, input: ConceptMapInput & { goal?: NewSubject["goal"] }): Promise<string> {
  if (!input.topic.trim()) throw new UserError("Escribe qué quieres aprender");
  const { map } = await generateConceptMap(c, input);
  return createSubjectFromMap(c.db, map, { origin: input.sources?.length ? "sources" : "topic", language: input.language, depth: input.depth, goal: input.goal });
}

export async function createEmptySubject(db: Database, title: string, language = "es"): Promise<string> {
  if (!title.trim()) throw new UserError("La materia necesita un título");
  const [s] = await db.insert(subjects).values({ title: title.trim(), language, origin: "manual" }).returning({ id: subjects.id });
  await db.insert(studyPlans).values({ subjectId: s!.id });
  return s!.id;
}

export interface Graph {
  concepts: (ConceptNode & { title: string; summary: string; moduleId: string | null; position: number })[];
  objectives: (ObjectiveInfo & { statement: string; bloom: string })[];
}

export async function getGraph(db: Database, subjectId: string): Promise<Graph> {
  const cs = await db.select().from(concepts).where(eq(concepts.subjectId, subjectId)).orderBy(asc(concepts.position));
  if (!cs.length) return { concepts: [], objectives: [] };
  const ids = cs.map((c) => c.id);
  const [edges, objs] = await Promise.all([
    db.select().from(conceptEdges).where(inArray(conceptEdges.toId, ids)),
    db.select().from(objectives).where(inArray(objectives.conceptId, ids)).orderBy(asc(objectives.position)),
  ]);
  const confusable = await db.select().from(conceptEdges).where(and(inArray(conceptEdges.fromId, ids), eq(conceptEdges.kind, "confusable")));
  return {
    concepts: cs.map((c) => ({
      id: c.id,
      title: c.title,
      summary: c.summary,
      moduleId: c.moduleId,
      position: c.position,
      prerequisites: edges.filter((e) => e.toId === c.id && e.kind === "prerequisite").map((e) => e.fromId),
      confusableWith: confusable.filter((e) => e.fromId === c.id).map((e) => e.toId),
    })),
    objectives: objs.map((o) => ({ id: o.id, conceptId: o.conceptId, order: o.position, statement: o.statement, bloom: o.bloom })),
  };
}

/* --------------------------------- editing -------------------------------- */

export async function addConcept(db: Database, subjectId: string, input: { title: string; summary?: string; moduleId?: string | null; objectives?: string[] }) {
  if (!input.title.trim()) throw new UserError("El concepto necesita un título");
  const existing = await db.select({ position: concepts.position }).from(concepts).where(eq(concepts.subjectId, subjectId));
  const position = existing.reduce((m, c) => Math.max(m, c.position + 1), 0);
  const [c] = await db.insert(concepts).values({ subjectId, title: input.title.trim(), summary: input.summary ?? "", moduleId: input.moduleId ?? null, position }).returning({ id: concepts.id });
  const list = input.objectives?.filter((o) => o.trim()) ?? [];
  await db.insert(objectives).values((list.length ? list : [`Explica ${input.title.trim()}`]).map((statement, i) => ({ conceptId: c!.id, statement, position: i })));
  return c!.id;
}

export async function updateConcept(db: Database, conceptId: string, patch: { title?: string; summary?: string }) {
  if (patch.title != null && !patch.title.trim()) throw new UserError("El concepto necesita un título");
  await db.update(concepts).set({ ...(patch.title != null ? { title: patch.title.trim() } : {}), ...(patch.summary != null ? { summary: patch.summary } : {}) }).where(eq(concepts.id, conceptId));
}

export async function deleteConcept(db: Database, conceptId: string) {
  await db.delete(concepts).where(eq(concepts.id, conceptId));
}

/** Add a prerequisite edge, refusing anything that would make the graph circular. */
export async function addPrerequisite(db: Database, subjectId: string, prerequisiteId: string, conceptId: string) {
  if (prerequisiteId === conceptId) throw new UserError("Un concepto no puede ser prerrequisito de sí mismo");
  const g = await getGraph(db, subjectId);
  const byId = new Map(g.concepts.map((c) => [c.id, c]));
  if (!byId.has(prerequisiteId) || !byId.has(conceptId)) throw new UserError("Concepto desconocido");
  const dependsOn = (from: string, target: string, seen = new Set<string>()): boolean => {
    if (from === target) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (byId.get(from)?.prerequisites ?? []).some((p) => dependsOn(p, target, seen));
  };
  if (dependsOn(prerequisiteId, conceptId)) throw new UserError("Ese prerrequisito crearía un ciclo");
  await db.insert(conceptEdges).values({ fromId: prerequisiteId, toId: conceptId, kind: "prerequisite" }).onConflictDoNothing();
}

export async function removePrerequisite(db: Database, prerequisiteId: string, conceptId: string) {
  await db.delete(conceptEdges).where(and(eq(conceptEdges.fromId, prerequisiteId), eq(conceptEdges.toId, conceptId), eq(conceptEdges.kind, "prerequisite")));
}

export async function addObjective(db: Database, conceptId: string, statement: string, bloom: "remember" | "understand" | "apply" | "analyze" | "evaluate" | "create" = "understand") {
  if (!statement.trim()) throw new UserError("El objetivo no puede estar vacío");
  const existing = await db.select({ position: objectives.position }).from(objectives).where(eq(objectives.conceptId, conceptId));
  const [o] = await db.insert(objectives).values({ conceptId, statement: statement.trim(), bloom, position: existing.reduce((m, x) => Math.max(m, x.position + 1), 0) }).returning({ id: objectives.id });
  return o!.id;
}

export async function listSubjects(db: Database) {
  return db.select().from(subjects).orderBy(asc(subjects.createdAt));
}

export async function archiveSubject(db: Database, subjectId: string, archived = true) {
  await db.update(subjects).set({ status: archived ? "archived" : "active" }).where(eq(subjects.id, subjectId));
}

export async function deleteSubject(db: Database, subjectId: string) {
  await db.delete(subjects).where(eq(subjects.id, subjectId));
}
