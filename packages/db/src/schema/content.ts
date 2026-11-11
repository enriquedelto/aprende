/**
 * What there is to learn: subject → module → concept → objective → item family → item variants,
 * plus lessons and the sources everything is grounded on.
 */
import { boolean, date, index, integer, jsonb, pgTable, primaryKey, text, uniqueIndex, uuid, vector } from "drizzle-orm/pg-core";
import { createdAt, EMBEDDING_DIMENSIONS, id, updatedAt } from "./_shared";

export type Bloom = "remember" | "understand" | "apply" | "analyze" | "evaluate" | "create";

export const subjects = pgTable("subjects", {
  id: id(),
  title: text().notNull(),
  description: text().notNull().default(""),
  language: text().notNull().default("es"),
  /** How deep the generated course goes. */
  depth: text().$type<"simple" | "standard" | "deep">().notNull().default("standard"),
  status: text().$type<"draft" | "active" | "archived">().notNull().default("active"),
  /** Where the map came from. */
  origin: text().$type<"topic" | "sources" | "anki" | "manual">().notNull().default("manual"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const goals = pgTable(
  "goals",
  {
    id: id(),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    statement: text().notNull(),
    /** Stage every concept should reach. */
    targetStage: text().$type<"demonstrated" | "retained" | "deep">().notNull().default("retained"),
    deadline: date({ mode: "string" }),
    achievedAt: date({ mode: "string" }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.subjectId)],
);

export const modules = pgTable(
  "modules",
  {
    id: id(),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    title: text().notNull(),
    position: integer().notNull().default(0),
  },
  (t) => [index().on(t.subjectId)],
);

export const concepts = pgTable(
  "concepts",
  {
    id: id(),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    moduleId: uuid().references(() => modules.id, { onDelete: "set null" }),
    title: text().notNull(),
    summary: text().notNull().default(""),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.subjectId, t.position)],
);

/** `from` is needed before `to` (prerequisite), or they are related / easily confused. */
export const conceptEdges = pgTable(
  "concept_edges",
  {
    fromId: uuid().notNull().references(() => concepts.id, { onDelete: "cascade" }),
    toId: uuid().notNull().references(() => concepts.id, { onDelete: "cascade" }),
    kind: text().$type<"prerequisite" | "related" | "confusable">().notNull().default("prerequisite"),
  },
  (t) => [primaryKey({ columns: [t.fromId, t.toId, t.kind] }), index().on(t.toId)],
);

/** The unit that is scheduled for review (D05). */
export const objectives = pgTable(
  "objectives",
  {
    id: id(),
    conceptId: uuid().notNull().references(() => concepts.id, { onDelete: "cascade" }),
    statement: text().notNull(),
    bloom: text().$type<Bloom>().notNull().default("understand"),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.conceptId, t.position)],
);

export type LessonBlock =
  | { type: "prequestion"; text: string }
  | { type: "text"; markdown: string }
  | { type: "example"; title: string; markdown: string }
  | { type: "worked"; title: string; steps: string[] }
  | { type: "diagram"; mermaid: string; caption: string }
  | { type: "retrieval"; objectiveId: string };

export const lessons = pgTable("lessons", {
  id: id(),
  conceptId: uuid().notNull().unique().references(() => concepts.id, { onDelete: "cascade" }),
  title: text().notNull(),
  createdAt: createdAt(),
});

export const lessonVersions = pgTable(
  "lesson_versions",
  {
    id: id(),
    lessonId: uuid().notNull().references(() => lessons.id, { onDelete: "cascade" }),
    version: integer().notNull(),
    blocks: jsonb().$type<LessonBlock[]>().notNull(),
    active: boolean().notNull().default(true),
    origin: text().$type<"generated" | "user">().notNull().default("generated"),
    promptVersion: text(),
    runId: uuid(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.lessonId, t.version)],
);

/** Isomorphic variants of one question; a review rotates through them. */
export const itemFamilies = pgTable(
  "item_families",
  {
    id: id(),
    objectiveId: uuid().notNull().references(() => objectives.id, { onDelete: "cascade" }),
    description: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.objectiveId)],
);

export const items = pgTable(
  "items",
  {
    id: id(),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    conceptId: uuid().notNull().references(() => concepts.id, { onDelete: "cascade" }),
    objectiveId: uuid().notNull().references(() => objectives.id, { onDelete: "cascade" }),
    familyId: uuid().references(() => itemFamilies.id, { onDelete: "set null" }),
    /** Id in the item type registry; payload and key are validated by that type. */
    type: text().notNull(),
    payload: jsonb().notNull(),
    /** The solution. Never sent to the client before an answer. */
    key: jsonb().notNull(),
    /** From least to most revealing; the last one is not the solution. */
    hints: jsonb().$type<string[]>().notNull().default([]),
    explanation: text().notNull().default(""),
    bloom: text().$type<Bloom>().notNull().default("understand"),
    /** Generator estimate 1..5; Elo corrects it with real answers. */
    difficultyPrior: integer().notNull().default(3),
    status: text().$type<"draft" | "verified" | "quarantine" | "retired">().notNull().default("draft"),
    /** Reserved items are used only in exams, never in practice (D06). */
    pool: text().$type<"practice" | "reserved">().notNull().default("practice"),
    transfer: boolean().notNull().default(false),
    origin: text().$type<"generated" | "user" | "imported">().notNull().default("generated"),
    promptVersion: text(),
    runId: uuid(),
    /** Why it was quarantined or what the verifier said. */
    verifyNote: text(),
    embedding: vector({ dimensions: EMBEDDING_DIMENSIONS }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.objectiveId, t.status, t.pool), index().on(t.conceptId), index().on(t.subjectId, t.status)],
);

/** Extra objectives an item also exercises (its main one is items.objectiveId). */
export const itemObjectives = pgTable(
  "item_objectives",
  {
    itemId: uuid().notNull().references(() => items.id, { onDelete: "cascade" }),
    objectiveId: uuid().notNull().references(() => objectives.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.objectiveId] })],
);

export const sources = pgTable(
  "sources",
  {
    id: id(),
    subjectId: uuid().references(() => subjects.id, { onDelete: "cascade" }),
    kind: text().$type<"pdf" | "url" | "video" | "note" | "anki" | "text">().notNull(),
    title: text().notNull(),
    uri: text(),
    /** Path under the uploads folder, for files. */
    file: text(),
    mime: text(),
    textLength: integer().notNull().default(0),
    status: text().$type<"pending" | "ready" | "error">().notNull().default("pending"),
    error: text(),
    meta: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.subjectId)],
);

export const sourceChunks = pgTable(
  "source_chunks",
  {
    id: id(),
    sourceId: uuid().notNull().references(() => sources.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    text: text().notNull(),
    /** Page, timestamp or heading, to point back at the source. */
    locator: text(),
    embedding: vector({ dimensions: EMBEDDING_DIMENSIONS }),
  },
  (t) => [uniqueIndex().on(t.sourceId, t.position), index("source_chunks_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops"))],
);

export const citations = pgTable(
  "citations",
  {
    id: id(),
    targetType: text().$type<"item" | "lesson_version" | "concept">().notNull(),
    targetId: uuid().notNull(),
    sourceId: uuid().references(() => sources.id, { onDelete: "set null" }),
    chunkId: uuid().references(() => sourceChunks.id, { onDelete: "set null" }),
    url: text(),
    quote: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.targetType, t.targetId)],
);
