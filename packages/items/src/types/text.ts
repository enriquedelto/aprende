/** Typed answers: cloze, short answer, numeric with units, math expression. */
import { all, create } from "mathjs";
import { z } from "zod";
import { defineItemType, graded, Markdown, matchesAny, normalizeText, parseNumber } from "../core";

const Compare = z.object({ accents: z.boolean().default(false), case: z.boolean().default(false) }).default({ accents: false, case: false });

/** Blanks are written {{id}} inside the text. */
export const blankIds = (text: string) => [...text.matchAll(/\{\{([\w-]+)\}\}/g)].map((m) => m[1]!);

export const cloze = defineItemType({
  id: "cloze",
  label: "Rellenar huecos",
  payload: z.object({ prompt: Markdown, text: z.string().min(1) }),
  key: z.object({ blanks: z.record(z.string(), z.array(z.string().min(1)).min(1)), compare: Compare }),
  response: z.object({ blanks: z.record(z.string(), z.string()) }),
  grade(p, k, r) {
    const ids = blankIds(p.text);
    const parts = ids.map((id) => ({ id, correct: matchesAny(r.blanks[id] ?? "", k.blanks[id] ?? [], k.compare), expected: k.blanks[id]?.[0] }));
    return graded(parts.length ? parts.filter((x) => x.correct).length / parts.length : 0, { parts });
  },
  verify(p, k) {
    const ids = blankIds(p.text);
    const out: string[] = [];
    if (!ids.length) out.push("El texto no tiene huecos");
    if (new Set(ids).size !== ids.length) out.push("Huecos con identificador repetido");
    for (const id of ids) if (!k.blanks[id]?.length) out.push(`Hueco sin solución: ${id}`);
    return out;
  },
  guess: () => 0.02,
  meta: { bloom: ["remember", "understand"], icap: "active", offline: true, deterministic: true },
});

export const short = defineItemType({
  id: "short",
  label: "Respuesta corta",
  payload: z.object({ prompt: Markdown }),
  key: z.object({
    accepted: z.array(z.string().min(1)).min(1),
    compare: Compare,
    /** When no accepted form matches, let a rubric decide instead of marking it wrong. */
    fallback: z.boolean().default(false),
    rubric: z.string().optional(),
  }),
  response: z.object({ text: z.string() }),
  grade(_p, k, r) {
    if (!normalizeText(r.text)) return graded(0);
    if (matchesAny(r.text, k.accepted, k.compare)) return graded(1);
    return k.fallback ? { status: "pending", reason: "fallback" } : graded(0, { parts: [{ id: "answer", correct: false, expected: k.accepted[0] }] });
  },
  verify: (_p, k) => (k.fallback && !k.rubric ? ["Corrección por rúbrica activada sin rúbrica"] : []),
  guess: () => 0.02,
  meta: { bloom: ["remember", "understand", "apply"], icap: "active", offline: true, deterministic: true },
});

export const numeric = defineItemType({
  id: "numeric",
  label: "Respuesta numérica",
  payload: z.object({ prompt: Markdown, unitHint: z.string().optional() }),
  key: z.object({
    /** In the base unit. */
    value: z.number(),
    abs: z.number().nonnegative().default(0),
    rel: z.number().nonnegative().default(0.01),
    /** unit → factor that converts it to the base unit ("km": 1000 when the base is metres). */
    units: z.record(z.string(), z.number()).default({}),
    requireUnit: z.boolean().default(false),
  }),
  response: z.object({ text: z.string() }),
  grade(_p, k, r) {
    const m = r.text.trim().match(/^(.*?[\d.,)])\s*([^\d\s.,()/+-][^\d]*)?$/u);
    const value = parseNumber(m?.[1] ?? r.text);
    const unit = m?.[2]?.trim() ?? "";
    if (value == null) return graded(0);
    const units = Object.keys(k.units);
    let factor = 1;
    if (unit) {
      const found = units.find((u) => normalizeText(u, { case: true }) === normalizeText(unit, { case: true }));
      if (!found) return graded(0, { parts: [{ id: "unit", correct: false, expected: units[0] }] });
      factor = k.units[found]!;
    } else if (k.requireUnit) return graded(0, { parts: [{ id: "unit", correct: false, expected: units[0] }] });
    const got = value * factor;
    const tolerance = Math.max(k.abs, Math.abs(k.value) * k.rel);
    return graded(Math.abs(got - k.value) <= tolerance + 1e-12 ? 1 : 0, { parts: [{ id: "value", correct: Math.abs(got - k.value) <= tolerance + 1e-12 }] });
  },
  verify(_p, k) {
    const out: string[] = [];
    if (!Number.isFinite(k.value)) out.push("La solución no es un número");
    if (k.requireUnit && !Object.keys(k.units).length) out.push("Se exige unidad pero no hay ninguna definida");
    if (Object.values(k.units).some((f) => !Number.isFinite(f) || f === 0)) out.push("Factor de unidad inválido");
    return out;
  },
  guess: () => 0.01,
  meta: { bloom: ["apply", "analyze"], icap: "active", offline: true, deterministic: true },
});

/* mathjs with the functions that can run arbitrary code or change the instance removed. */
const math = create(all as never);
const mathParse = math.parse.bind(math);
const blocked = () => {
  throw new Error("Función no permitida");
};
math.import({ import: blocked, createUnit: blocked, evaluate: blocked, parse: blocked, simplify: blocked, derivative: blocked, resolve: blocked, reviver: blocked }, { override: true });

/** A learner may type "2x", "sen(x)", "x^2" or "x²"; normalise the common variants. */
export function normalizeExpression(s: string): string {
  return s
    .replace(/−/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/\bsen\b/g, "sin")
    .replace(/\btg\b/g, "tan")
    .replace(/\bln\b/g, "log")
    .replace(/(\d),(\d)/g, "$1.$2");
}

function sampler(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Two expressions are taken as equivalent when they agree at many random points.
 * Returns null if either cannot be evaluated at all.
 */
export function equivalent(a: string, b: string, variables: string[], domain: [number, number] = [0.5, 3], points = 24, tol = 1e-6): boolean | null {
  let fa, fb;
  try {
    fa = mathParse(normalizeExpression(a)).compile();
    fb = mathParse(normalizeExpression(b)).compile();
  } catch {
    return null;
  }
  const random = sampler(12345);
  let compared = 0;
  for (let i = 0; i < points; i++) {
    const scope = Object.fromEntries(variables.map((v) => [v, domain[0] + random() * (domain[1] - domain[0])]));
    let x: unknown, y: unknown;
    try {
      x = fa.evaluate({ ...scope });
      y = fb.evaluate({ ...scope });
    } catch {
      return null;
    }
    if (typeof x !== "number" || typeof y !== "number") return null;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    compared += 1;
    if (Math.abs(x - y) > tol * Math.max(1, Math.abs(x), Math.abs(y))) return false;
  }
  return compared >= points / 2 ? true : null;
}

export const mathExpr = defineItemType({
  id: "math",
  label: "Expresión matemática",
  payload: z.object({ prompt: Markdown, variables: z.array(z.string().regex(/^[a-zA-Z]\w*$/)).default([]) }),
  key: z.object({ expression: z.string().min(1), domain: z.tuple([z.number(), z.number()]).default([0.5, 3]) }),
  response: z.object({ expression: z.string() }),
  grade(p, k, r) {
    if (!r.expression.trim()) return graded(0);
    return graded(equivalent(r.expression, k.expression, p.variables, k.domain) === true ? 1 : 0);
  },
  verify(p, k) {
    if (k.domain[0] >= k.domain[1]) return ["Dominio de comprobación inválido"];
    return equivalent(k.expression, k.expression, p.variables, k.domain) === true ? [] : ["La expresión solución no se puede evaluar con las variables declaradas"];
  },
  guess: () => 0.01,
  meta: { bloom: ["apply", "analyze"], icap: "active", offline: true, deterministic: true },
});
