/** Constructive types: free explanation, faded worked example, find the error, code with tests. */
import { z } from "zod";
import { defineItemType, graded, Markdown, matchesAny, parseNumber } from "../core";

export const Rubric = z.array(z.object({ id: z.string().min(1), criterion: z.string().min(1), weight: z.number().positive().default(1) })).min(1);
export type Rubric = z.infer<typeof Rubric>;

/** What the grader returns for each criterion: not met, partly, met. */
export const CriterionResult = z.object({ id: z.string(), met: z.union([z.literal(0), z.literal(0.5), z.literal(1)]), quote: z.string().default(""), note: z.string().default("") });
export type CriterionResult = z.infer<typeof CriterionResult>;

export const RUBRIC_PASS = 0.7;

/** The rubric is frozen with the item; the score is arithmetic, not a model's opinion. */
export function scoreRubric(rubric: Rubric, results: CriterionResult[]) {
  const byId = new Map(results.map((r) => [r.id, r]));
  const total = rubric.reduce((s, c) => s + c.weight, 0);
  const got = rubric.reduce((s, c) => s + c.weight * (byId.get(c.id)?.met ?? 0), 0);
  const score = total ? got / total : 0;
  return { score, correct: score >= RUBRIC_PASS, parts: rubric.map((c) => ({ id: c.id, correct: (byId.get(c.id)?.met ?? 0) === 1 })) };
}

export const explain = defineItemType({
  id: "explain",
  label: "Explicar con tus palabras",
  payload: z.object({ prompt: Markdown, minWords: z.number().int().positive().default(15) }),
  key: z.object({ rubric: Rubric, modelAnswer: z.string().min(1) }),
  response: z.object({ text: z.string() }),
  grade(p, _k, r) {
    const words = r.text.trim().split(/\s+/).filter(Boolean).length;
    return words < Math.min(5, p.minWords) ? graded(0) : { status: "pending", reason: "rubric" };
  },
  verify: (_p, k) => (new Set(k.rubric.map((c) => c.id)).size === k.rubric.length ? [] : ["Criterios de rúbrica con identificador repetido"]),
  guess: () => 0,
  meta: { bloom: ["understand", "analyze", "evaluate", "create"], icap: "constructive", offline: false, deterministic: false },
});

const StepKey = z.union([z.object({ accepted: z.array(z.string().min(1)).min(1) }), z.object({ value: z.number(), rel: z.number().nonnegative().default(0.01) })]);

export const worked = defineItemType({
  id: "worked",
  label: "Completar un ejemplo resuelto",
  payload: z.object({ prompt: Markdown, steps: z.array(z.object({ id: z.string().min(1), text: z.string().min(1), blank: z.boolean().default(false) })).min(2) }),
  key: z.object({ steps: z.record(z.string(), StepKey) }),
  response: z.object({ steps: z.record(z.string(), z.string()) }),
  grade(p, k, r) {
    const blanks = p.steps.filter((s) => s.blank);
    const parts = blanks.map((s) => {
      const key = k.steps[s.id];
      const given = r.steps[s.id] ?? "";
      let ok = false;
      if (key && "accepted" in key) ok = matchesAny(given, key.accepted);
      else if (key) {
        const n = parseNumber(given);
        ok = n != null && Math.abs(n - key.value) <= Math.max(1e-9, Math.abs(key.value) * key.rel);
      }
      return { id: s.id, correct: ok, expected: key && "accepted" in key ? key.accepted[0] : key ? String(key.value) : undefined };
    });
    return graded(parts.length ? parts.filter((x) => x.correct).length / parts.length : 0, { parts });
  },
  verify(p, k) {
    const out: string[] = [];
    const blanks = p.steps.filter((s) => s.blank);
    if (!blanks.length) out.push("Ningún paso por completar");
    if (blanks.length === p.steps.length) out.push("Todos los pasos están en blanco: eso es un problema, no un ejemplo");
    for (const s of blanks) if (!k.steps[s.id]) out.push(`Paso sin solución: ${s.id}`);
    return out;
  },
  guess: () => 0.02,
  meta: { bloom: ["understand", "apply"], icap: "constructive", offline: true, deterministic: true },
});

export const findError = defineItemType({
  id: "error",
  label: "Encontrar el error",
  payload: z.object({ prompt: Markdown, lines: z.array(z.string().min(1)).min(2) }),
  key: z.object({ line: z.number().int().nonnegative(), why: z.string().min(1) }),
  response: z.object({ line: z.number().int(), why: z.string().optional() }),
  grade: (_p, k, r) => graded(r.line === k.line ? 1 : 0, { parts: [{ id: "line", correct: r.line === k.line, expected: String(k.line + 1) }] }),
  verify: (p, k) => (k.line < p.lines.length ? [] : ["La línea del error no existe"]),
  guess: (p) => 1 / p.lines.length,
  meta: { bloom: ["analyze", "evaluate"], icap: "constructive", offline: true, deterministic: true },
});

export const code = defineItemType({
  id: "code",
  label: "Código con tests",
  payload: z.object({
    prompt: Markdown,
    language: z.enum(["python", "javascript"]),
    starter: z.string().default(""),
    /** Run in the browser against the learner code (D10). */
    tests: z.array(z.object({ name: z.string().min(1), code: z.string().min(1) })).min(1),
  }),
  key: z.object({ solution: z.string().min(1) }),
  response: z.object({ code: z.string(), results: z.array(z.object({ name: z.string(), passed: z.boolean(), message: z.string().optional() })) }),
  grade(p, _k, r) {
    const byName = new Map(r.results.map((x) => [x.name, x.passed]));
    const parts = p.tests.map((t) => ({ id: t.name, correct: byName.get(t.name) === true }));
    return graded(parts.filter((x) => x.correct).length / parts.length, { parts });
  },
  verify: (p) => (new Set(p.tests.map((t) => t.name)).size === p.tests.length ? [] : ["Tests con nombre repetido"]),
  guess: () => 0,
  meta: { bloom: ["apply", "create"], icap: "constructive", offline: true, deterministic: true },
});
