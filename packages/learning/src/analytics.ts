/** Honest measurement helpers: calibration and predicted-versus-real retention (E11, E25). */

export interface CalibrationBin {
  from: number;
  to: number;
  n: number;
  meanConfidence: number;
  accuracy: number;
}

/** Groups answers by stated confidence. A calibrated learner has accuracy ≈ confidence in every bin. */
export function calibration(answers: { confidence: number | null; correct: boolean }[], bins = 5): { bins: CalibrationBin[]; n: number; overconfidence: number | null } {
  const rated = answers.filter((a): a is { confidence: number; correct: boolean } => a.confidence != null);
  const out: CalibrationBin[] = [];
  for (let i = 0; i < bins; i++) {
    const from = i / bins;
    const to = (i + 1) / bins;
    const inBin = rated.filter((a) => a.confidence >= from && (i === bins - 1 ? a.confidence <= to : a.confidence < to));
    out.push({
      from,
      to,
      n: inBin.length,
      meanConfidence: inBin.length ? inBin.reduce((s, a) => s + a.confidence, 0) / inBin.length : 0,
      accuracy: inBin.length ? inBin.filter((a) => a.correct).length / inBin.length : 0,
    });
  }
  const overconfidence = rated.length ? rated.reduce((s, a) => s + a.confidence, 0) / rated.length - rated.filter((a) => a.correct).length / rated.length : null;
  return { bins: out, n: rated.length, overconfidence };
}

/** Compares what the scheduler predicted at review time with what happened. */
export function retentionReport(reviews: { predicted: number; recalled: boolean }[]) {
  if (!reviews.length) return { n: 0, predicted: null, actual: null, gap: null };
  const predicted = reviews.reduce((s, r) => s + r.predicted, 0) / reviews.length;
  const actual = reviews.filter((r) => r.recalled).length / reviews.length;
  return { n: reviews.length, predicted, actual, gap: actual - predicted };
}

/** Reviews expected per day over the next days, from due dates. */
export function forecastLoad(dueDates: Date[], today: Date, days = 14): { date: string; count: number }[] {
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const out = Array.from({ length: days }, (_, i) => ({ date: new Date(start + i * 86_400_000).toISOString().slice(0, 10), count: 0 }));
  for (const d of dueDates) {
    const idx = Math.max(0, Math.floor((d.getTime() - start) / 86_400_000));
    if (idx < days) out[idx]!.count += 1;
  }
  return out;
}
