/**
 * Evidence (append-only) and the state derived from it.
 *
 * `attempts`, `grading_results` and `events` are the source of truth and are never updated or
 * deleted by the app. Everything under "derived state" can be dropped and rebuilt with replay (D04).
 */
import { boolean, date, index, integer, jsonb, pgTable, primaryKey, real, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, ts, updatedAt } from "./_shared";
import { concepts, items, objectives, subjects } from "./content";

/* ------------------------------- evidence ------------------------------- */

export const attempts = pgTable(
  "attempts",
  {
    id: id(),
    at: ts().notNull(),
    sessionId: uuid(),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    conceptId: uuid().notNull().references(() => concepts.id, { onDelete: "cascade" }),
    objectiveId: uuid().notNull().references(() => objectives.id, { onDelete: "cascade" }),
    itemId: uuid().notNull().references(() => items.id, { onDelete: "cascade" }),
    context: text().$type<"lesson" | "practice" | "review" | "diagnostic" | "mastery_check" | "exam">().notNull(),
    response: jsonb().notNull(),
    /** Null while a rubric grade is pending; the final value lives in grading_results. */
    score: real(),
    correct: boolean(),
    confidence: real(),
    hintsUsed: integer().notNull().default(0),
    solutionRevealed: boolean().notNull().default(false),
    latencyMs: integer(),
    transfer: boolean().notNull().default(false),
    /** Snapshot of the item facts the models need, so replay does not depend on later edits. */
    guess: real().notNull().default(0.1),
    difficultyPrior: integer().notNull().default(3),
    /** Deterministic grade detail (parts, misconception label). */
    detail: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    /** Set by the client so an answer queued offline is stored once. */
    clientId: text().unique(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.subjectId, t.at), index().on(t.objectiveId, t.at), index().on(t.itemId), index().on(t.sessionId)],
);

/** Rubric grades arrive later and are appended, never written back onto the attempt. */
export const gradingResults = pgTable(
  "grading_results",
  {
    id: id(),
    attemptId: uuid().notNull().references(() => attempts.id, { onDelete: "cascade" }),
    score: real().notNull(),
    correct: boolean().notNull(),
    criteria: jsonb().$type<{ id: string; met: number; quote: string; note: string }[]>().notNull().default([]),
    feedback: text().notNull().default(""),
    misconception: text(),
    model: text(),
    promptVersion: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.attemptId)],
);

export const events = pgTable(
  "events",
  {
    id: id(),
    at: ts().notNull(),
    /** lesson_seen, concept_skipped, concept_unskipped, prior_set change the state; the rest is telemetry. */
    type: text().notNull(),
    subjectId: uuid().references(() => subjects.id, { onDelete: "cascade" }),
    conceptId: uuid().references(() => concepts.id, { onDelete: "cascade" }),
    sessionId: uuid(),
    payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index().on(t.subjectId, t.at), index().on(t.type)],
);

/* ----------------------------- derived state ---------------------------- */

export const memoryStates = pgTable(
  "memory_states",
  {
    objectiveId: uuid().primaryKey().references(() => objectives.id, { onDelete: "cascade" }),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    stability: real().notNull(),
    stabilityFast: real().notNull(),
    difficulty: real().notNull(),
    dueAt: ts().notNull(),
    lastReviewAt: ts(),
    state: integer().notNull(),
    scheduleStatus: text().$type<"new" | "learning" | "review">().notNull(),
    reps: integer().notNull().default(0),
    lapses: integer().notNull().default(0),
    scheduledDays: real().notNull().default(0),
    learningStep: integer().notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.subjectId, t.dueAt)],
);

export const reviewLogs = pgTable(
  "review_logs",
  {
    id: id(),
    attemptId: uuid().notNull().references(() => attempts.id, { onDelete: "cascade" }),
    objectiveId: uuid().notNull().references(() => objectives.id, { onDelete: "cascade" }),
    rating: integer().notNull(),
    reviewTime: ts().notNull(),
    /** Retrievability the model predicted at the moment of the review (null on the first one). */
    predicted: real(),
    /** The pre-review card, as ts-fsrs returns it; needed for undo and for the optimizer. */
    snapshot: jsonb().$type<Record<string, unknown>>().notNull(),
    modelVersion: text().notNull(),
    paramsId: uuid(),
  },
  (t) => [index().on(t.objectiveId, t.reviewTime), index().on(t.attemptId)],
);

export const masteryStates = pgTable("mastery_states", {
  conceptId: uuid().primaryKey().references(() => concepts.id, { onDelete: "cascade" }),
  subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
  pKnown: real().notNull(),
  stage: text().$type<"unseen" | "seen" | "practiced" | "demonstrated" | "retained" | "deep">().notNull().default("unseen"),
  skipped: boolean().notNull().default(false),
  seen: boolean().notNull().default(false),
  attempts: integer().notNull().default(0),
  unaidedCorrect: integer().notNull().default(0),
  checkPassedAt: ts(),
  spacedPassAt: ts(),
  transferPassAt: ts(),
  lastAttemptAt: ts(),
  updatedAt: updatedAt(),
});

export const itemStats = pgTable("item_stats", {
  itemId: uuid().primaryKey().references(() => items.id, { onDelete: "cascade" }),
  attempts: integer().notNull().default(0),
  correct: integer().notNull().default(0),
  difficulty: real().notNull().default(0),
  confidentWrong: integer().notNull().default(0),
  flagged: boolean().notNull().default(false),
  lastShownAt: ts(),
});

export const abilityEstimates = pgTable("ability_estimates", {
  subjectId: uuid().primaryKey().references(() => subjects.id, { onDelete: "cascade" }),
  theta: real().notNull().default(0),
  attempts: integer().notNull().default(0),
});

export const fsrsParams = pgTable("fsrs_params", {
  id: id(),
  modelVersion: text().notNull(),
  weights: jsonb().$type<number[]>().notNull(),
  reviewsUsed: integer().notNull(),
  metrics: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  active: boolean().notNull().default(false),
  createdAt: createdAt(),
});

export const misconceptions = pgTable(
  "misconceptions",
  {
    id: id(),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    conceptId: uuid().notNull().references(() => concepts.id, { onDelete: "cascade" }),
    label: text().notNull(),
    status: text().$type<"open" | "resolved">().notNull().default("open"),
    count: integer().notNull().default(1),
    /** Correct unaided answers on the concept since it was last seen; enough of them resolve it. */
    cleanSince: integer().notNull().default(0),
    firstSeenAt: ts().notNull(),
    lastSeenAt: ts().notNull(),
    resolvedAt: ts(),
  },
  (t) => [uniqueIndex().on(t.conceptId, t.label), index().on(t.subjectId, t.status)],
);

export const misconceptionAttempts = pgTable(
  "misconception_attempts",
  {
    misconceptionId: uuid().notNull().references(() => misconceptions.id, { onDelete: "cascade" }),
    attemptId: uuid().notNull().references(() => attempts.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.misconceptionId, t.attemptId] })],
);

/* -------------------------------- studying ------------------------------- */

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    /** Null for a session that mixes subjects. */
    subjectId: uuid().references(() => subjects.id, { onDelete: "cascade" }),
    kind: text().$type<"daily" | "diagnostic" | "exam" | "free">().notNull().default("daily"),
    budgetMinutes: integer(),
    startedAt: ts().notNull(),
    endedAt: ts(),
    summary: jsonb().$type<Record<string, unknown>>(),
  },
  (t) => [index().on(t.startedAt)],
);

export const sessionItems = pgTable(
  "session_items",
  {
    id: id(),
    sessionId: uuid().notNull().references(() => sessions.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    kind: text().$type<"review" | "practice" | "new" | "mastery_check" | "transfer" | "relearn" | "diagnostic" | "exam">().notNull(),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    conceptId: uuid().notNull().references(() => concepts.id, { onDelete: "cascade" }),
    objectiveId: uuid().notNull().references(() => objectives.id, { onDelete: "cascade" }),
    itemId: uuid().references(() => items.id, { onDelete: "set null" }),
    /** Why the selector put it here, with the evidence rows, so the UI can explain it. */
    reason: text().notNull(),
    detail: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    status: text().$type<"pending" | "done" | "skipped">().notNull().default("pending"),
    attemptId: uuid(),
  },
  (t) => [index().on(t.sessionId, t.position)],
);

export const studyPlans = pgTable("study_plans", {
  id: id(),
  subjectId: uuid().notNull().unique().references(() => subjects.id, { onDelete: "cascade" }),
  dailyMinutes: integer().notNull().default(20),
  /** 0 = Sunday … 6 = Saturday; empty means every day. */
  weekdays: jsonb().$type<number[]>().notNull().default([]),
  deadline: date({ mode: "string" }),
  maxNewPerDay: integer().notNull().default(8),
  /** Implementation intention (E20): "after breakfast, at my desk". */
  whenWhere: text().notNull().default(""),
  updatedAt: updatedAt(),
});

export const exams = pgTable(
  "exams",
  {
    id: id(),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    title: text().notNull(),
    status: text().$type<"open" | "done">().notNull().default("open"),
    sessionId: uuid(),
    createdAt: createdAt(),
    finishedAt: ts(),
    score: real(),
    report: jsonb().$type<Record<string, unknown>>(),
  },
  (t) => [index().on(t.subjectId)],
);

export const examItems = pgTable(
  "exam_items",
  {
    examId: uuid().notNull().references(() => exams.id, { onDelete: "cascade" }),
    itemId: uuid().notNull().references(() => items.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    attemptId: uuid(),
  },
  (t) => [primaryKey({ columns: [t.examId, t.itemId] })],
);

/* ----------------------------- tutor and notes --------------------------- */

export const conversations = pgTable(
  "conversations",
  {
    id: id(),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    conceptId: uuid().references(() => concepts.id, { onDelete: "set null" }),
    itemId: uuid().references(() => items.id, { onDelete: "set null" }),
    mode: text().$type<"tutor" | "highlight" | "feynman">().notNull().default("tutor"),
    title: text().notNull().default(""),
    /** Text the learner selected in a lesson, for highlight threads. */
    quote: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.subjectId), index().on(t.conceptId)],
);

export const messages = pgTable(
  "messages",
  {
    id: id(),
    conversationId: uuid().notNull().references(() => conversations.id, { onDelete: "cascade" }),
    role: text().$type<"user" | "assistant">().notNull(),
    content: text().notNull(),
    /** 0 question, 1 nudge, 2 hint, 3 worked step. The tutor never reaches "solution" in practice (E16). */
    helpLevel: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.conversationId, t.createdAt)],
);

export const notes = pgTable(
  "notes",
  {
    id: id(),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    conceptId: uuid().references(() => concepts.id, { onDelete: "set null" }),
    body: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.subjectId)],
);
