/**
 * Elo for item difficulty and learner ability (E24, Pelánek 2016).
 * Difficulty starts from the generator estimate and is corrected by real answers.
 */
export const expected = (theta: number, difficulty: number) => 1 / (1 + Math.exp(-(theta - difficulty)));

/** Step size shrinks as evidence accumulates (uncertainty function). */
export const kFactor = (n: number, base = 0.6, decay = 0.08) => base / (1 + decay * n);

export function eloUpdate(theta: number, thetaN: number, difficulty: number, difficultyN: number, score: number) {
  const e = expected(theta, difficulty);
  return {
    expected: e,
    theta: theta + kFactor(thetaN) * (score - e),
    difficulty: difficulty + kFactor(difficultyN) * (e - score),
  };
}

/** Map a 1..5 generator difficulty estimate to the logit scale. */
export const priorDifficulty = (level: number) => (Math.min(5, Math.max(1, level)) - 3) * 0.8;
