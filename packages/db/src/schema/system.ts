/** Settings, AI accounting and cache, content reports, experiments, jobs and backups. */
import { boolean, index, integer, jsonb, pgTable, real, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, ts, updatedAt } from "./_shared";

export const settings = pgTable("settings", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: updatedAt(),
});

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: id(),
  endpoint: text().notNull().unique(),
  keys: jsonb().$type<{ p256dh: string; auth: string }>().notNull(),
  userAgent: text(),
  createdAt: createdAt(),
});

export const reminders = pgTable("reminders", {
  id: id(),
  kind: text().$type<"study" | "weekly_summary">().notNull(),
  /** Local time "HH:MM". */
  time: text().notNull().default("19:00"),
  weekdays: jsonb().$type<number[]>().notNull().default([]),
  enabled: boolean().notNull().default(true),
  lastSentAt: ts(),
});

export const aiUsage = pgTable(
  "ai_usage",
  {
    id: id(),
    feature: text().notNull(),
    backend: text().notNull(),
    model: text(),
    inputTokens: integer().notNull().default(0),
    outputTokens: integer().notNull().default(0),
    costUsd: real(),
    durationMs: integer(),
    ok: text().notNull().default("ok"),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt)],
);

/** Every generation, keyed by a hash of its input: the cache and the audit trail in one. */
export const generationRuns = pgTable(
  "generation_runs",
  {
    id: id(),
    feature: text().notNull(),
    promptVersion: text().notNull(),
    model: text().notNull(),
    inputHash: text().notNull(),
    output: jsonb(),
    status: text().$type<"ok" | "error">().notNull().default("ok"),
    error: text(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.feature, t.promptVersion, t.model, t.inputHash)],
);

/** "This is wrong": the learner flags content; it is quarantined and reviewed (E26). */
export const contentReports = pgTable(
  "content_reports",
  {
    id: id(),
    targetType: text().$type<"item" | "lesson_version" | "concept">().notNull(),
    targetId: uuid().notNull(),
    note: text().notNull().default(""),
    /** `auto` reports come from the statistical flag on an item. */
    origin: text().$type<"user" | "auto">().notNull().default("user"),
    status: text().$type<"open" | "fixed" | "dismissed">().notNull().default("open"),
    resolution: text(),
    createdAt: createdAt(),
    resolvedAt: ts(),
  },
  (t) => [index().on(t.status), index().on(t.targetType, t.targetId)],
);

/** n=1 experiments on policy settings (for example desired retention 0.85 against 0.9). */
export const experiments = pgTable("experiments", {
  id: id(),
  name: text().notNull(),
  hypothesis: text().notNull().default(""),
  /** Setting that changes, and its two values. */
  variable: text().notNull(),
  variants: jsonb().$type<{ a: unknown; b: unknown }>().notNull(),
  /** subjectId → "a" | "b". */
  assignment: jsonb().$type<Record<string, "a" | "b">>().notNull().default({}),
  status: text().$type<"running" | "done">().notNull().default("running"),
  startedAt: ts().notNull(),
  endedAt: ts(),
  result: jsonb().$type<Record<string, unknown>>(),
});

export const jobRuns = pgTable(
  "job_runs",
  {
    id: id(),
    job: text().notNull(),
    status: text().$type<"ok" | "error" | "deferred">().notNull(),
    startedAt: ts().notNull(),
    durationMs: integer(),
    detail: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index().on(t.job, t.startedAt)],
);

export const backups = pgTable("backups", {
  id: id(),
  file: text().notNull(),
  sizeBytes: integer(),
  createdAt: createdAt(),
  restoreTestedAt: ts(),
  ok: boolean(),
  note: text(),
});
