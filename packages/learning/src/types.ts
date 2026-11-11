/** Shared types of the learning core. Everything here is pure: no database, no network, no clock. */

export type AttemptContext = "lesson" | "practice" | "review" | "diagnostic" | "mastery_check" | "exam";

/** One graded answer. The attempts log is append-only and is the single source of truth. */
export interface Attempt {
  id: string;
  at: Date;
  sessionId: string | null;
  subjectId: string;
  conceptId: string;
  objectiveId: string;
  itemId: string;
  context: AttemptContext;
  /** 0..1, partial credit allowed. */
  score: number;
  correct: boolean;
  /** Self-reported before seeing the solution, 0..1, or null if not asked. */
  confidence: number | null;
  hintsUsed: number;
  /** The learner asked to see the solution: never counts as proof (E16). */
  solutionRevealed: boolean;
  latencyMs: number | null;
  /** The item probes transfer to a new context (E18). */
  transfer: boolean;
  /** Chance of a blind guess being right (0.25 for a 4-option question, ~0 for open answers). */
  guess?: number;
  /** Generator difficulty estimate 1..5, used as the Elo prior for a new item. */
  difficultyPrior?: number;
}

/** Things that are not answers but change the state. */
export type LearningEvent =
  | { type: "lesson_seen"; at: Date; conceptId: string }
  | { type: "concept_skipped"; at: Date; conceptId: string }
  | { type: "concept_unskipped"; at: Date; conceptId: string }
  | { type: "prior_set"; at: Date; conceptId: string; pKnown: number };

/** FSRS memory of one objective (the card is the objective, not the item: D05). */
export interface MemoryState {
  cardId: string;
  stability: number;
  stabilityFast: number;
  difficulty: number;
  dueAt: Date;
  lastReviewAt: Date | null;
  state: number;
  scheduleStatus: "new" | "learning" | "review";
  reps: number;
  lapses: number;
  scheduledDays: number;
  learningStep: number;
}

export interface ReviewLog extends Omit<MemoryState, "reps" | "lapses"> {
  reviewTime: Date;
  rating: number;
}

export type Stage = "unseen" | "seen" | "practiced" | "demonstrated" | "retained" | "deep";
export const STAGE_ORDER: Stage[] = ["unseen", "seen", "practiced", "demonstrated", "retained", "deep"];
export const stageAtLeast = (s: Stage, min: Stage) => STAGE_ORDER.indexOf(s) >= STAGE_ORDER.indexOf(min);

export interface ConceptMastery {
  conceptId: string;
  pKnown: number;
  stage: Stage;
  /** Skipped is its own state: it never means known. */
  skipped: boolean;
  /** A lesson was opened. */
  seen: boolean;
  attempts: number;
  unaidedCorrect: number;
  /** Unaided pass in a mastery check, diagnostic or exam. */
  checkPassedAt: Date | null;
  /** Unaided pass at least a day after the previous review of that objective. */
  spacedPassAt: Date | null;
  /** Unaided pass on a transfer probe. */
  transferPassAt: Date | null;
  lastAttemptAt: Date | null;
}

export interface ItemStats {
  itemId: string;
  attempts: number;
  correct: number;
  /** Elo difficulty on the logit scale; 0 = average. */
  difficulty: number;
  /** Wrong answers given with high confidence: a hint that the key may be wrong. */
  confidentWrong: number;
  flagged: boolean;
}

export interface Ability {
  subjectId: string;
  theta: number;
  attempts: number;
}

export interface ConceptNode {
  id: string;
  /** Concepts that must be mastered first. */
  prerequisites: string[];
  /** Concepts easily confused with this one: good interleaving partners (E05). */
  confusableWith?: string[];
}
