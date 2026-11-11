/**
 * AI features. Each call: budget check → cache lookup by input hash → provider → Zod validation →
 * usage record → cache store. The subscription shares its limit with Claude Code, so a repeated
 * call is wasted quota: everything deterministic is cached forever (D07).
 *
 * Nothing here decides what counts as learning; it only produces content and grades against a
 * frozen rubric. The app decides (D03).
 */
import { createHash } from "node:crypto";
import { aiUsage, and, eq, generationRuns, gte, settings, sql, type Database } from "@aprende/db";
import { checkItem, getItemType, gradeItem, normalizeText, scoreRubric, type Rubric } from "@aprende/items";
import { z } from "zod";
import { PROMPT_VERSIONS, PROMPTS, type Feature } from "./prompts";
import { getProvider } from "./provider";
import * as S from "./schemas";
import { AiError, type AiContent, type AiProvider, type Effort } from "./types";

export interface AiCtx {
  db: Database;
  provider?: AiProvider;
  signal?: AbortSignal;
  now?: Date;
}

/* ------------------------------ configuration ---------------------------- */

const TIER: Record<Feature, "design" | "fast"> = { concept_map: "design", lesson: "design", items: "design", verify_item: "fast", grade_open: "fast", tutor: "fast" };

/** Course design uses the most capable model; grading and checking use a faster one. Override per tier by env. */
export function modelFor(feature: Feature, env = process.env): string {
  return TIER[feature] === "design" ? (env.AI_MODEL_DESIGN ?? "claude-opus-5-5") : (env.AI_MODEL_FAST ?? "claude-sonnet-5-5");
}

export async function dailyLimit(db: Database, env = process.env): Promise<number> {
  const [row] = await db.select().from(settings).where(eq(settings.key, "ai.dailyLimit")).limit(1);
  const v = Number(row?.value ?? env.AI_DAILY_LIMIT ?? 150);
  return Number.isFinite(v) ? v : 150;
}

export async function budgetStatus(db: Database, now = new Date()) {
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const [[used], limit] = await Promise.all([db.select({ n: sql<number>`count(*)::int` }).from(aiUsage).where(and(gte(aiUsage.createdAt, dayStart), eq(aiUsage.ok, "ok"))), dailyLimit(db)]);
  return { usedToday: used?.n ?? 0, limit, remaining: Math.max(0, limit - (used?.n ?? 0)) };
}

/* --------------------------------- call ---------------------------------- */

const textBlock = (text: string): AiContent[] => [{ type: "text", text }];
const hashInput = (system: string, content: AiContent[]) => createHash("sha256").update(system).update("\u0000").update(JSON.stringify(content)).digest("hex");

interface CallOptions {
  effort?: Effort;
  /** Conversation turns are never cached. */
  cache?: boolean;
}

async function call<Sc extends z.ZodType>(c: AiCtx, feature: Feature, system: string, content: AiContent[], schema: Sc, opts: CallOptions = {}): Promise<{ data: z.infer<Sc>; runId: string | null; cached: boolean; model: string }> {
  const provider = c.provider ?? getProvider();
  const model = provider.backend === "mock" ? "mock" : modelFor(feature);
  const version = PROMPT_VERSIONS[feature];
  const inputHash = hashInput(system, content);
  const useCache = opts.cache !== false;

  if (useCache) {
    const [hit] = await c.db
      .select()
      .from(generationRuns)
      .where(and(eq(generationRuns.feature, feature), eq(generationRuns.promptVersion, version), eq(generationRuns.model, model), eq(generationRuns.inputHash, inputHash), eq(generationRuns.status, "ok")))
      .limit(1);
    if (hit) {
      const parsed = schema.safeParse(hit.output);
      if (parsed.success) return { data: parsed.data, runId: hit.id, cached: true, model };
    }
  }

  if (provider.backend !== "mock") {
    const b = await budgetStatus(c.db, c.now);
    if (b.remaining <= 0) throw new AiError(`Presupuesto diario de IA agotado (${b.limit} peticiones). Se reanuda mañana.`, "quota");
  }

  try {
    const { data, usage } = await provider.structured({ feature, system, content, schema, model: provider.backend === "mock" ? undefined : model, effort: opts.effort ?? "medium", signal: c.signal });
    await c.db.insert(aiUsage).values({ feature, backend: provider.backend, model, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, costUsd: usage.costUsd, durationMs: usage.durationMs, ok: "ok" });
    let runId: string | null = null;
    if (useCache) {
      const [run] = await c.db
        .insert(generationRuns)
        .values({ feature, promptVersion: version, model, inputHash, output: data as object, status: "ok" })
        .onConflictDoUpdate({ target: [generationRuns.feature, generationRuns.promptVersion, generationRuns.model, generationRuns.inputHash], set: { output: data as object, status: "ok", error: null } })
        .returning({ id: generationRuns.id });
      runId = run?.id ?? null;
    }
    return { data, runId, cached: false, model };
  } catch (e) {
    await c.db.insert(aiUsage).values({ feature, backend: provider.backend, model, ok: e instanceof AiError ? e.code : "error" });
    throw e;
  }
}

const sourcesBlock = (sources?: string[]) => (sources?.length ? `\n\n${sources.map((s) => `<fuente>\n${s}\n</fuente>`).join("\n")}` : "");

/* ------------------------------- generation ------------------------------ */

export interface ConceptMapInput {
  topic: string;
  depth: "simple" | "standard" | "deep";
  language: string;
  /** What the learner already knows or wants, in their words. */
  notes?: string;
  sources?: string[];
}

export async function generateConceptMap(c: AiCtx, input: ConceptMapInput) {
  const content = textBlock(`<tema>${input.topic}</tema>\nProfundidad: ${input.depth}${input.notes ? `\nNotas del alumno: ${input.notes}` : ""}${sourcesBlock(input.sources)}`);
  const { data, runId } = await call(c, "concept_map", PROMPTS.concept_map(input.language), content, S.ConceptMap, { effort: "high" });
  return { map: sanitizeMap(data), runId };
}

/** Drop edges to unknown concepts, self-references and anything that would create a cycle. */
export function sanitizeMap(map: S.ConceptMap): S.ConceptMap {
  const all = map.modules.flatMap((m) => m.concepts);
  const keys = new Set<string>();
  for (const k of all) {
    let key = k.key;
    for (let i = 2; keys.has(key); i++) key = `${k.key}-${i}`;
    k.key = key;
    keys.add(key);
  }
  const accepted = new Map<string, string[]>();
  const reaches = (from: string, target: string, seen = new Set<string>()): boolean => {
    if (from === target) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (accepted.get(from) ?? []).some((p) => reaches(p, target, seen));
  };
  for (const k of all) {
    const ok: string[] = [];
    accepted.set(k.key, ok);
    for (const p of new Set(k.prerequisites)) {
      // Adding k → p is a cycle if p already depends on k.
      if (p === k.key || !keys.has(p) || reaches(p, k.key)) continue;
      ok.push(p);
    }
    k.prerequisites = ok;
    k.confusableWith = [...new Set(k.confusableWith)].filter((x) => x !== k.key && keys.has(x));
  }
  return map;
}

export interface LessonInput {
  concept: string;
  summary: string;
  objectives: string[];
  prerequisites: string[];
  language: string;
  sources?: string[];
}

export async function generateLesson(c: AiCtx, input: LessonInput) {
  const content = textBlock(
    `<concepto>${input.concept}</concepto>\nResumen: ${input.summary}\nObjetivos:\n${input.objectives.map((o) => `- ${o}`).join("\n")}\nPrerrequisitos ya dominados: ${input.prerequisites.join(", ") || "ninguno"}${sourcesBlock(input.sources)}`,
  );
  const { data, runId } = await call(c, "lesson", PROMPTS.lesson(input.language), content, S.LessonDraft, { effort: "medium" });
  return { lesson: data, runId };
}

export interface ItemsInput {
  concept: string;
  summary: string;
  objectives: { statement: string; bloom: string }[];
  language: string;
  /** Variants wanted per objective, split between practice and the reserved bank by the app. */
  perObjective?: number;
  sources?: string[];
}

export interface ValidItem {
  objectiveIndex: number;
  family: string;
  type: string;
  payload: unknown;
  key: unknown;
  hints: string[];
  explanation: string;
  bloom: z.infer<typeof S.BloomLevel>;
  difficulty: number;
  transfer: boolean;
}

export async function generateItems(c: AiCtx, input: ItemsInput) {
  const n = input.perObjective ?? 6;
  const content = textBlock(
    `Concepto: ${input.concept}\nResumen: ${input.summary}\nCrea unas ${n} preguntas por objetivo, en al menos dos familias, con una de transferencia.\nObjetivos:\n${input.objectives.map((o, i) => `[${i}] ${o.statement} (${o.bloom})`).join("\n")}${sourcesBlock(input.sources)}`,
  );
  const { data, runId } = await call(c, "items", PROMPTS.items(input.language), content, S.GeneratedItems, { effort: "high" });
  const valid: ValidItem[] = [];
  const rejected: { type: string; problems: string[] }[] = [];
  for (const it of data.items) {
    let payload: unknown, key: unknown;
    try {
      payload = JSON.parse(it.payloadJson);
      key = JSON.parse(it.keyJson);
    } catch {
      rejected.push({ type: it.type, problems: ["JSON inválido"] });
      continue;
    }
    if (it.objectiveIndex >= input.objectives.length) {
      rejected.push({ type: it.type, problems: ["Objetivo inexistente"] });
      continue;
    }
    const check = checkItem(it.type, payload, key);
    if (!check.ok) {
      rejected.push({ type: it.type, problems: check.problems });
      continue;
    }
    valid.push({ objectiveIndex: it.objectiveIndex, family: it.family, type: it.type, payload: check.payload, key: check.key, hints: it.hints.slice(0, 3), explanation: it.explanation, bloom: it.bloom, difficulty: it.difficulty, transfer: it.transfer });
  }
  return { items: valid, rejected, runId };
}

/* ------------------------------ verification ----------------------------- */

export type Verdict = { status: "verified" | "quarantine"; note: string };

/**
 * Second pass (E26): a model answers the item without the key and the app grades that answer with
 * the same grader a learner gets. A mismatch or a reported ambiguity sends the item to quarantine.
 * This catches slips, not errors the model makes consistently; reports and statistics cover those.
 */
export async function verifyItem(c: AiCtx, item: { type: string; payload: unknown; key: unknown }): Promise<Verdict> {
  const t = getItemType(item.type);
  if (!t.meta.deterministic) return { status: "verified", note: "Corrección por rúbrica: sin clave que contrastar" };
  if (item.type === "code") return { status: "verified", note: "Se comprueba ejecutando los tests con la solución de referencia" };
  const content = textBlock(`<tipo>${item.type}</tipo>\nPregunta (payload): ${JSON.stringify(item.payload)}\nEsquema de la respuesta: ${JSON.stringify(z.toJSONSchema(t.response))}`);
  const { data } = await call(c, "verify_item", PROMPTS.verify_item(), content, S.BlindAnswer, { effort: "medium" });
  if (!data.sure) return { status: "quarantine", note: `Ambigua: ${data.problem || "sin detalle"}` };
  try {
    const g = gradeItem(item.type, item.payload, item.key, JSON.parse(data.responseJson));
    if (g.status === "pending") return { status: "verified", note: "Respuesta fuera de las formas aceptadas; decide la rúbrica" };
    return g.correct ? { status: "verified", note: "La resolución a ciegas coincide con la clave" } : { status: "quarantine", note: `La resolución a ciegas no coincide con la clave: ${data.responseJson.slice(0, 200)}` };
  } catch {
    return { status: "quarantine", note: "La resolución a ciegas no tiene el formato de respuesta" };
  }
}

/* --------------------------------- grading ------------------------------- */

export interface OpenGradeInput {
  prompt: string;
  rubric: Rubric;
  modelAnswer: string;
  answer: string;
  language: string;
}

export async function gradeOpen(c: AiCtx, input: OpenGradeInput) {
  const content = textBlock(
    `Pregunta: ${input.prompt}\nRúbrica:\n${input.rubric.map((r) => `- [${r.id}] ${r.criterion} (peso ${r.weight ?? 1})`).join("\n")}\nRespuesta modelo (referencia, no la única válida): ${input.modelAnswer}\n<respuesta_alumno>\n${input.answer}\n</respuesta_alumno>`,
  );
  const { data, model } = await call(c, "grade_open", PROMPTS.grade_open(input.language), content, S.OpenGrade);
  // A quote that is not in the answer is not evidence: that criterion does not count as fully met.
  const answerNorm = normalizeText(input.answer);
  const criteria = data.criteria
    .filter((cr) => input.rubric.some((r) => r.id === cr.id))
    .map((cr) => (cr.met === 1 && cr.quote && !answerNorm.includes(normalizeText(cr.quote)) ? { ...cr, met: 0.5 as const, note: `${cr.note} (cita no encontrada en la respuesta)`.trim() } : cr));
  const s = scoreRubric(input.rubric, criteria);
  return { ...s, criteria, feedback: data.feedback, misconception: data.misconception.trim() || null, model, promptVersion: PROMPT_VERSIONS.grade_open };
}

/* ---------------------------------- tutor -------------------------------- */

export interface TutorInput {
  language: string;
  concept: string;
  /** The exercise being worked on, if any. */
  exercise?: { prompt: string; solution: string; hints: string[] };
  /** Text the learner selected in a lesson. */
  quote?: string;
  history: { role: "user" | "assistant"; content: string }[];
  message: string;
  /** Help level reached so far in this conversation. */
  helpLevel: number;
}

/** Strings whose presence in a reply would hand over the answer. */
export function solutionFingerprints(type: string, payload: unknown, key: unknown): string[] {
  const k = key as Record<string, unknown>;
  const p = payload as Record<string, unknown>;
  const out: string[] = [];
  const optionText = (id: unknown) => (Array.isArray(p.options) ? (p.options as { id: string; text: string }[]).find((o) => o.id === id)?.text : undefined);
  if (type === "mcq") out.push(optionText(k.correct) ?? "");
  if (type === "multi" && Array.isArray(k.correct)) out.push(...(k.correct as string[]).map((id) => optionText(id) ?? ""));
  if (type === "short" && Array.isArray(k.accepted)) out.push(...(k.accepted as string[]));
  if (type === "cloze" && k.blanks) out.push(...Object.values(k.blanks as Record<string, string[]>).flat());
  if (type === "numeric" && typeof k.value === "number") out.push(String(k.value), String(k.value).replace(".", ","));
  if (type === "math" && typeof k.expression === "string") out.push(k.expression);
  if (type === "code" && typeof k.solution === "string") out.push(k.solution);
  // Very short strings ("2", "sí") would match by accident and are not worth guarding.
  return out.map((x) => normalizeText(x)).filter((x) => x.length >= 3);
}

export const leaksSolution = (reply: string, fingerprints: string[]) => {
  const r = normalizeText(reply).replace(/\s+/g, " ");
  return fingerprints.some((f) => r.includes(f));
};

/**
 * One tutor turn. The model is told not to reveal the answer; the app checks anyway and, if the
 * reply contains it, replaces the reply with the next stored hint (invariant 2, E16).
 */
export async function tutorReply(c: AiCtx, input: TutorInput, fingerprints: string[] = []) {
  const transcript = input.history.map((h) => `${h.role === "user" ? "Alumno" : "Tutor"}: ${h.content}`).join("\n");
  const content = textBlock(
    `Concepto: ${input.concept}\nNivel de ayuda alcanzado: ${input.helpLevel}` +
      (input.exercise ? `\nEjercicio: ${input.exercise.prompt}\n<solucion_oculta>${input.exercise.solution}</solucion_oculta>\nPistas preparadas: ${input.exercise.hints.join(" | ") || "ninguna"}` : "") +
      (input.quote ? `\nFragmento subrayado: «${input.quote}»` : "") +
      `\n<conversacion>\n${transcript}\nAlumno: ${input.message}\n</conversacion>`,
  );
  const { data } = await call(c, "tutor", PROMPTS.tutor(input.language), content, S.TutorReply, { cache: false, effort: "low" });
  // Help rises one level at a time, and only after the learner has tried.
  const helpLevel = Math.min(data.helpLevel, input.helpLevel + 1, 3);
  if (leaksSolution(data.message, fingerprints)) {
    const hint = input.exercise?.hints[Math.min(input.helpLevel, (input.exercise?.hints.length ?? 1) - 1)];
    return { message: hint ? `Una pista: ${hint}` : "No puedo darte la respuesta, pero dime qué paso te bloquea y lo vemos juntos.", helpLevel, guarded: true };
  }
  return { message: data.message, helpLevel, guarded: false };
}
