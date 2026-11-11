/**
 * Spaced repetition on top of ts-fsrs v6 (FSRS-7). Evidence: E03.
 * The card is the objective; the item shown rotates between variants.
 */
import { DefaultScheduler, Rating } from "ts-fsrs";
import type { Attempt, MemoryState, ReviewLog } from "./types";

export interface SchedulerConfig {
  desiredRetention: number;
  maximumInterval: number;
  /** FSRS-7 weights (34). Omit to use the preset. */
  weights?: number[];
  enableFuzz: boolean;
}

export const DEFAULT_SCHEDULER_CONFIG: SchedulerConfig = { desiredRetention: 0.9, maximumInterval: 3650, enableFuzz: false };
export const FSRS_MODEL_VERSION = "FSRS-7";

type Fsrs = Awaited<ReturnType<typeof DefaultScheduler>>;

export interface Scheduler {
  config: SchedulerConfig;
  newMemory(objectiveId: string, now: Date): MemoryState;
  review(memory: MemoryState, rating: Rating, now: Date): { memory: MemoryState; log: ReviewLog };
  /** Probability of recalling right now, 0..1. New cards return 0. */
  retrievability(memory: MemoryState, now: Date): number;
  rollback(memory: MemoryState, log: ReviewLog): MemoryState;
}

export async function createScheduler(config: Partial<SchedulerConfig> = {}): Promise<Scheduler> {
  const cfg = { ...DEFAULT_SCHEDULER_CONFIG, ...config };
  const fsrs: Fsrs = await DefaultScheduler({
    desiredRetention: cfg.desiredRetention,
    maximumInterval: cfg.maximumInterval,
    enableFuzz: cfg.enableFuzz,
    // One review per objective per session: short learning steps would only add noise.
    enableShortTerm: false,
    ...(cfg.weights ? { weights: cfg.weights } : {}),
  } as Parameters<typeof DefaultScheduler>[0]);

  return {
    config: cfg,
    newMemory: (objectiveId, now) => fsrs.newCard({ now, cardId: objectiveId } as never) as unknown as MemoryState,
    review(memory, rating, now) {
      const r = fsrs.review({ card: memory as never, grade: rating as never, now });
      return { memory: r.card as unknown as MemoryState, log: r.revlog as unknown as ReviewLog };
    },
    retrievability(memory, now) {
      if (!memory.lastReviewAt || memory.stability <= 0) return 0;
      const elapsed = fsrs.chrono.difference(memory.lastReviewAt as never, now as never) as number;
      return fsrs.model.forgettingCurve(memory as never, Math.max(0, elapsed)) as number;
    },
    rollback: (memory, log) => fsrs.rollback({ card: memory as never, revlog: log as never } as never) as unknown as MemoryState,
  };
}

/**
 * The only place where an answer becomes an FSRS rating.
 * Seeing the solution or failing is a lapse; needing hints is "hard"; "easy" needs both
 * a correct unaided answer and high stated confidence, so that fluency alone never inflates intervals.
 */
export function ratingFor(a: Pick<Attempt, "correct" | "score" | "hintsUsed" | "solutionRevealed" | "confidence">): Rating {
  if (a.solutionRevealed || !a.correct) return Rating.Again;
  if (a.hintsUsed > 0 || a.score < 0.999) return Rating.Hard;
  if (a.confidence != null && a.confidence >= 0.9) return Rating.Easy;
  return Rating.Good;
}

export { Rating };
