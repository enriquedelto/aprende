/**
 * Item type registry (D08). A type is a self-contained module: schemas, grader, verifier, metadata.
 * Nothing outside this package knows concrete types, so adding one needs no migration.
 *
 * The key (solution) is a separate object from the payload on purpose: the client receives the
 * payload only, so the answer cannot leak before the learner responds.
 */
import { z } from "zod";

export type Bloom = "remember" | "understand" | "apply" | "analyze" | "evaluate" | "create";
export type Icap = "passive" | "active" | "constructive" | "interactive";

export interface Graded {
  status: "graded";
  /** 0..1 */
  score: number;
  correct: boolean;
  /** Per-part results the UI can show (which blank, which pair, which test). */
  parts?: { id: string; correct: boolean; expected?: string }[];
  /** Label of the misconception the answer reveals, when the item declares one. */
  misconception?: string;
}

/** Needs a rubric and a model: the app queues it and the session moves on. */
export interface Pending {
  status: "pending";
  reason: "rubric" | "fallback";
}

export type GradeResult = Graded | Pending;

export interface ItemType<P = unknown, K = unknown, R = unknown> {
  id: string;
  label: string;
  payload: z.ZodType<P>;
  key: z.ZodType<K>;
  response: z.ZodType<R>;
  /** Pure and deterministic. */
  grade(payload: P, key: K, response: R): GradeResult;
  /** Structural problems that make the item invalid; empty when fine. No model involved. */
  verify(payload: P, key: K): string[];
  /** Chance that a blind guess is right; feeds BKT. */
  guess(payload: P): number;
  meta: { bloom: Bloom[]; icap: Icap; offline: boolean; deterministic: boolean };
}

export const defineItemType = <P, K, R>(t: ItemType<P, K, R>) => t;

export const graded = (score: number, extra: Partial<Graded> = {}, passMark = 0.999): Graded => {
  const s = Math.min(1, Math.max(0, score));
  return { status: "graded", score: s, correct: s >= passMark, ...extra };
};

/** Free-text comparison: case, accents, spacing and trailing punctuation do not matter unless asked. */
export function normalizeText(s: string, opts: { accents?: boolean; case?: boolean } = {}): string {
  let out = s.normalize("NFKC").trim().replace(/\s+/g, " ").replace(/[.,;:!?¡¿]+$/u, "").trim();
  if (!opts.case) out = out.toLocaleLowerCase("es");
  if (!opts.accents) out = out.normalize("NFD").replace(/\p{Diacritic}/gu, "").normalize("NFC");
  return out;
}

export const matchesAny = (answer: string, accepted: string[], opts?: { accents?: boolean; case?: boolean }) => {
  const a = normalizeText(answer, opts);
  return a.length > 0 && accepted.some((x) => normalizeText(x, opts) === a);
};

/** Parses "3,5", "3.5", "1 234,5", "2e3", "1/4". Returns null when it is not a number. */
export function parseNumber(raw: string): number | null {
  const s = raw.trim().replace(/−/g, "-").replace(/\s+/g, "");
  if (!s) return null;
  const frac = s.match(/^(-?\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)$/);
  if (frac) {
    const d = Number(frac[2]!.replace(",", "."));
    return d === 0 ? null : Number(frac[1]!.replace(",", ".")) / d;
  }
  let t = s;
  if (t.includes(",") && t.includes(".")) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else t = t.replace(",", ".");
  if (!/^-?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export const Markdown = z.string().min(1);
export const Option = z.object({ id: z.string().min(1), text: z.string().min(1) });
export const unique = (xs: string[]) => new Set(xs).size === xs.length;
