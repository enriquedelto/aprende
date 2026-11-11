/**
 * Fits the FSRS-7 parameters to the learner's own review history (E03). Native code: worker only.
 * With few reviews a fit is noise, so below the threshold nothing changes and the presets stay.
 */
import { computeParameters, FSRSBindingItem, FSRSBindingReview } from "@open-spaced-repetition/binding";
import { fsrsStatus, MIN_REVIEWS_TO_OPTIMIZE, rebuild, reviewHistories, saveFsrsParams, type Ctx } from "@aprende/core";
import { subjects } from "@aprende/db";

/**
 * One training item per review after the first of each objective: the history up to that review,
 * whose last entry is the outcome to predict.
 */
export function toTrainingItems(histories: { reviews: { rating: number; deltaDays: number }[] }[]) {
  const items: FSRSBindingItem[] = [];
  for (const h of histories) {
    for (let n = 2; n <= h.reviews.length; n++) items.push(new FSRSBindingItem(h.reviews.slice(0, n).map((r) => new FSRSBindingReview(r.rating, r.deltaDays))));
  }
  return items;
}

export async function optimizeFsrs(c: Ctx, opts: { force?: boolean } = {}) {
  const status = await fsrsStatus(c.db);
  if (status.reviews < MIN_REVIEWS_TO_OPTIMIZE && !opts.force) return { optimized: false, reason: `Solo hay ${status.reviews} repasos; hacen falta ${MIN_REVIEWS_TO_OPTIMIZE}.` };
  if (status.active && status.reviews < status.active.reviewsUsed * 1.25 && !opts.force) return { optimized: false, reason: "No hay suficientes repasos nuevos desde el último ajuste." };

  const items = toTrainingItems(await reviewHistories(c.db));
  if (items.length < 50) return { optimized: false, reason: "Demasiado pocas secuencias de repaso." };
  const weights = await computeParameters(items, { enableShortTerm: false, modelVersion: "FSRS-7", numRelearningSteps: 0 });
  await saveFsrsParams(c.db, [...weights], status.reviews, { trainingItems: items.length });

  // New parameters change every interval: recompute the derived state from the log.
  for (const s of await c.db.select({ id: subjects.id }).from(subjects)) await rebuild(c.db, s.id);
  return { optimized: true, reviews: status.reviews, trainingItems: items.length };
}
