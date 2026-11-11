/**
 * Adaptive placement over the prerequisite graph (E13).
 * A right answer on a concept makes its prerequisites likely known; a wrong one makes what depends
 * on it likely unknown. Each question is asked where it settles the most concepts.
 */
import type { ConceptNode } from "./types";

export interface DiagnosticState {
  p: Record<string, number>;
  asked: string[];
  maxQuestions: number;
}

export interface DiagnosticOptions {
  prior?: number;
  maxQuestions?: number;
}

const UNSURE_LOW = 0.25;
const UNSURE_HIGH = 0.75;

function closure(concepts: ConceptNode[], id: string, direction: "up" | "down"): Set<string> {
  const byId = new Map(concepts.map((c) => [c.id, c]));
  const children = new Map<string, string[]>();
  for (const c of concepts) for (const p of c.prerequisites) children.set(p, [...(children.get(p) ?? []), c.id]);
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    const next = direction === "up" ? (byId.get(cur)?.prerequisites ?? []) : (children.get(cur) ?? []);
    for (const n of next) if (byId.has(n) && !out.has(n)) (out.add(n), stack.push(n));
  }
  return out;
}

export function startDiagnostic(concepts: ConceptNode[], opts: DiagnosticOptions = {}): DiagnosticState {
  const prior = opts.prior ?? 0.5;
  return { p: Object.fromEntries(concepts.map((c) => [c.id, prior])), asked: [], maxQuestions: opts.maxQuestions ?? Math.min(12, concepts.length) };
}

const unsure = (p: number) => p > UNSURE_LOW && p < UNSURE_HIGH;

/** The concept whose answer would settle the most still-uncertain concepts; null when done. */
export function nextConcept(concepts: ConceptNode[], s: DiagnosticState): string | null {
  if (s.asked.length >= s.maxQuestions) return null;
  let best: { id: string; gain: number } | null = null;
  for (const c of concepts) {
    if (s.asked.includes(c.id) || !unsure(s.p[c.id] ?? 0.5)) continue;
    const up = [...closure(concepts, c.id, "up")].filter((x) => unsure(s.p[x] ?? 0.5)).length;
    const down = [...closure(concepts, c.id, "down")].filter((x) => unsure(s.p[x] ?? 0.5)).length;
    // Expected number settled, assuming either answer is equally likely; +1 for the concept itself.
    const gain = 1 + (up + down) / 2 - Math.abs(up - down) * 0.01;
    if (!best || gain > best.gain) best = { id: c.id, gain };
  }
  return best?.id ?? null;
}

export function recordAnswer(concepts: ConceptNode[], s: DiagnosticState, conceptId: string, correct: boolean): DiagnosticState {
  const p = { ...s.p };
  if (correct) {
    p[conceptId] = 0.9;
    for (const a of closure(concepts, conceptId, "up")) p[a] = Math.max(p[a] ?? 0, 0.8);
  } else {
    p[conceptId] = 0.1;
    for (const d of closure(concepts, conceptId, "down")) p[d] = Math.min(p[d] ?? 1, 0.15);
  }
  return { ...s, p, asked: [...s.asked, conceptId] };
}

/**
 * Priors for BKT. Only concepts answered correctly are proven; inferred ones get a high prior
 * but still need their own mastery check (skipped or inferred never means demonstrated).
 */
export function diagnosticResult(s: DiagnosticState) {
  return {
    priors: s.p,
    likelyKnown: Object.entries(s.p).filter(([, v]) => v >= UNSURE_HIGH).map(([k]) => k),
    likelyUnknown: Object.entries(s.p).filter(([, v]) => v <= UNSURE_LOW).map(([k]) => k),
    questions: s.asked.length,
  };
}
