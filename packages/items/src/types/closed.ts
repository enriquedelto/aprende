/** Closed-answer types: single choice, multiple choice, true/false, ordering, matching. */
import { z } from "zod";
import { defineItemType, graded, Markdown, Option, unique } from "../core";

export const mcq = defineItemType({
  id: "mcq",
  label: "Opción múltiple",
  payload: z.object({ prompt: Markdown, options: z.array(Option).min(2).max(8) }),
  key: z.object({
    correct: z.string(),
    /** option id → the misconception that choosing it reveals. */
    distractors: z.record(z.string(), z.string()).default({}),
  }),
  response: z.object({ choice: z.string() }),
  grade: (_p, k, r) => (r.choice === k.correct ? graded(1) : graded(0, { misconception: k.distractors[r.choice], parts: [{ id: r.choice, correct: false, expected: k.correct }] })),
  verify(p, k) {
    const out: string[] = [];
    const ids = p.options.map((o) => o.id);
    if (!unique(ids)) out.push("Opciones con identificador repetido");
    if (!unique(p.options.map((o) => o.text.trim().toLowerCase()))) out.push("Opciones con el mismo texto");
    if (!ids.includes(k.correct)) out.push("La opción correcta no existe");
    if (p.options.length < 3) out.push("Menos de tres opciones");
    for (const d of Object.keys(k.distractors)) if (!ids.includes(d) || d === k.correct) out.push(`Distractor inválido: ${d}`);
    return out;
  },
  guess: (p) => 1 / p.options.length,
  meta: { bloom: ["remember", "understand", "apply", "analyze"], icap: "active", offline: true, deterministic: true },
});

export const multi = defineItemType({
  id: "multi",
  label: "Selección múltiple",
  payload: z.object({ prompt: Markdown, options: z.array(Option).min(3).max(10) }),
  key: z.object({ correct: z.array(z.string()).min(1) }),
  response: z.object({ choices: z.array(z.string()) }),
  grade(_p, k, r) {
    const right = new Set(k.correct);
    const chosen = new Set(r.choices);
    const hits = [...chosen].filter((c) => right.has(c)).length;
    const wrong = chosen.size - hits;
    // Wrong picks cancel right ones, so ticking everything scores nothing.
    const score = Math.max(0, (hits - wrong) / right.size);
    return graded(score, { correct: hits === right.size && wrong === 0 });
  },
  verify(p, k) {
    const out: string[] = [];
    const ids = p.options.map((o) => o.id);
    if (!unique(ids)) out.push("Opciones con identificador repetido");
    if (!unique(k.correct)) out.push("Respuestas correctas repetidas");
    if (k.correct.some((c) => !ids.includes(c))) out.push("Una respuesta correcta no existe");
    if (k.correct.length === ids.length) out.push("Todas las opciones son correctas");
    return out;
  },
  guess: (p) => 1 / 2 ** p.options.length,
  meta: { bloom: ["remember", "understand", "analyze"], icap: "active", offline: true, deterministic: true },
});

export const tf = defineItemType({
  id: "tf",
  label: "Verdadero o falso con justificación",
  payload: z.object({ prompt: Markdown, statement: z.string().min(1) }),
  key: z.object({ value: z.boolean(), why: z.string().min(1) }),
  /** The justification is not graded here: it is shown next to the model explanation (E06). */
  response: z.object({ value: z.boolean(), justification: z.string().optional() }),
  grade: (_p, k, r) => graded(r.value === k.value ? 1 : 0),
  verify: () => [],
  guess: () => 0.5,
  meta: { bloom: ["remember", "understand", "evaluate"], icap: "constructive", offline: true, deterministic: true },
});

export const order = defineItemType({
  id: "order",
  label: "Ordenar",
  payload: z.object({ prompt: Markdown, items: z.array(Option).min(3).max(10) }),
  key: z.object({ order: z.array(z.string()).min(3) }),
  response: z.object({ order: z.array(z.string()) }),
  grade(_p, k, r) {
    const pos = new Map(r.order.map((id, i) => [id, i]));
    if (r.order.length !== k.order.length || k.order.some((id) => !pos.has(id))) return graded(0);
    let ok = 0;
    let total = 0;
    // Share of pairs in the right relative order: one swap costs little, a reversal costs everything.
    for (let i = 0; i < k.order.length; i++)
      for (let j = i + 1; j < k.order.length; j++) {
        total += 1;
        if (pos.get(k.order[i]!)! < pos.get(k.order[j]!)!) ok += 1;
      }
    return graded(ok / total);
  },
  verify(p, k) {
    const ids = p.items.map((o) => o.id);
    const out: string[] = [];
    if (!unique(ids)) out.push("Elementos con identificador repetido");
    if (k.order.length !== ids.length || !unique(k.order) || k.order.some((x) => !ids.includes(x))) out.push("El orden correcto no coincide con los elementos");
    return out;
  },
  guess: (p) => 1 / [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800][p.items.length]!,
  meta: { bloom: ["understand", "apply", "analyze"], icap: "active", offline: true, deterministic: true },
});

export const match = defineItemType({
  id: "match",
  label: "Emparejar",
  payload: z.object({ prompt: Markdown, left: z.array(Option).min(2).max(8), right: z.array(Option).min(2).max(10) }),
  key: z.object({ pairs: z.record(z.string(), z.string()) }),
  response: z.object({ pairs: z.record(z.string(), z.string()) }),
  grade(p, k, r) {
    const parts = p.left.map((l) => ({ id: l.id, correct: r.pairs[l.id] === k.pairs[l.id], expected: k.pairs[l.id] }));
    return graded(parts.filter((x) => x.correct).length / parts.length, { parts });
  },
  verify(p, k) {
    const out: string[] = [];
    const rights = p.right.map((o) => o.id);
    if (!unique(p.left.map((o) => o.id)) || !unique(rights)) out.push("Identificadores repetidos");
    for (const l of p.left) if (!k.pairs[l.id] || !rights.includes(k.pairs[l.id]!)) out.push(`Sin pareja válida: ${l.id}`);
    return out;
  },
  guess: (p) => 1 / p.right.length ** p.left.length,
  meta: { bloom: ["remember", "understand"], icap: "active", offline: true, deterministic: true },
});
