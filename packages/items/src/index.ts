import { z } from "zod";
import type { GradeResult, ItemType } from "./core";
import { match, mcq, multi, order, tf } from "./types/closed";
import { code, explain, findError, worked } from "./types/open";
import { cloze, mathExpr, numeric, short } from "./types/text";

export * from "./core";
export { blankIds, equivalent, normalizeExpression } from "./types/text";
export { CriterionResult, Rubric, RUBRIC_PASS, scoreRubric } from "./types/open";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyType = ItemType<any, any, any>;

const registry = new Map<string, AnyType>();

export function registerItemType(t: AnyType) {
  if (registry.has(t.id)) throw new Error(`Tipo de ítem duplicado: ${t.id}`);
  registry.set(t.id, t);
}

for (const t of [mcq, multi, tf, cloze, short, numeric, mathExpr, order, match, explain, worked, findError, code]) registerItemType(t);

export const itemTypes = () => [...registry.values()];
export const itemTypeIds = () => [...registry.keys()];

export function getItemType(id: string): AnyType {
  const t = registry.get(id);
  if (!t) throw new Error(`Tipo de ítem desconocido: ${id}`);
  return t;
}

export class ItemError extends Error {}

/** Validate stored or generated content. Returns the parsed values (defaults applied) and structural problems. */
export function checkItem(type: string, payload: unknown, key: unknown): { ok: boolean; problems: string[]; payload?: unknown; key?: unknown } {
  const t = registry.get(type);
  if (!t) return { ok: false, problems: [`Tipo de ítem desconocido: ${type}`] };
  const p = t.payload.safeParse(payload);
  const k = t.key.safeParse(key);
  if (!p.success || !k.success) {
    return { ok: false, problems: [...(p.success ? [] : [z.prettifyError(p.error)]), ...(k.success ? [] : [z.prettifyError(k.error)])] };
  }
  const problems = t.verify(p.data, k.data);
  return { ok: problems.length === 0, problems, payload: p.data, key: k.data };
}

/** Grade a response. Throws ItemError on malformed input so bad data never becomes an attempt. */
export function gradeItem(type: string, payload: unknown, key: unknown, response: unknown): GradeResult {
  const t = getItemType(type);
  const p = t.payload.safeParse(payload);
  const k = t.key.safeParse(key);
  const r = t.response.safeParse(response);
  if (!p.success || !k.success) throw new ItemError("Ítem con formato inválido");
  if (!r.success) throw new ItemError(`Respuesta con formato inválido: ${z.prettifyError(r.error)}`);
  return t.grade(p.data, k.data, r.data);
}

export const guessChance = (type: string, payload: unknown): number => {
  const t = getItemType(type);
  const p = t.payload.safeParse(payload);
  return p.success ? t.guess(p.data) : 0.1;
};
