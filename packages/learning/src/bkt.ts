/**
 * Bayesian Knowledge Tracing per concept (E23, Corbett & Anderson 1995).
 * With a single learner the parameters cannot be fitted reliably, so they start from
 * declared defaults; the UI says so.
 */
export interface BktParams {
  /** P(L0): known before any practice. */
  prior: number;
  /** P(T): learned at each opportunity. */
  learn: number;
  /** P(S): knows it but answers wrong. */
  slip: number;
  /** P(G): does not know it but answers right. */
  guess: number;
}

export const DEFAULT_BKT: BktParams = { prior: 0.2, learn: 0.15, slip: 0.1, guess: 0.2 };

const clamp01 = (x: number) => Math.min(0.999, Math.max(0.001, x));

/** Posterior P(known) after seeing one answer, before the learning transition. */
export function posterior(pKnown: number, correct: boolean, p: BktParams): number {
  const k = clamp01(pKnown);
  return correct
    ? (k * (1 - p.slip)) / (k * (1 - p.slip) + (1 - k) * p.guess)
    : (k * p.slip) / (k * p.slip + (1 - k) * (1 - p.guess));
}

/**
 * Full update. `weight` (0..1) scales how much this answer is believed:
 * a hinted answer moves the estimate less, a revealed solution not at all.
 * `guess` can be overridden per item (a 4-option question has 0.25, an open answer ~0).
 */
export function update(pKnown: number, correct: boolean, params: BktParams = DEFAULT_BKT, weight = 1, guess?: number): number {
  const p = guess == null ? params : { ...params, guess: clamp01(guess) };
  const w = Math.min(1, Math.max(0, weight));
  if (w === 0) return clamp01(pKnown);
  const post = posterior(pKnown, correct, p);
  const next = post + (1 - post) * p.learn;
  return clamp01(pKnown + w * (next - pKnown));
}

/** Probability of answering the next item right. */
export function predictCorrect(pKnown: number, params: BktParams = DEFAULT_BKT, guess = params.guess): number {
  return pKnown * (1 - params.slip) + (1 - pKnown) * guess;
}
