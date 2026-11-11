/**
 * Derived learner state and the one function that advances it.
 *
 * The attempts log is immutable (D04). Everything in LearnerState can be rebuilt from it with
 * `replay`, so a better model or new parameters never lose history. The live app calls
 * `applyAttempt` with the same code path, which is what makes replay exact.
 */
import * as bkt from "./bkt";
import { eloUpdate, priorDifficulty } from "./elo";
import { ratingFor, type Scheduler } from "./scheduler";
import type { Ability, Attempt, ConceptMastery, ItemStats, LearningEvent, MemoryState, ReviewLog, Stage } from "./types";

export const ALGORITHM_VERSION = "learning-1";

export interface Policy {
  bkt: bkt.BktParams;
  /** P(known) needed to enter "demonstrated". */
  masteryThreshold: number;
  /** Below this the concept must be demonstrated again. */
  demotionThreshold: number;
  /** Weight lost per hint used on a correct answer. */
  hintPenalty: number;
  minHintWeight: number;
  /** Weight of a second attempt on the same objective in the same session. */
  repeatWeight: number;
  /** Weight of the retrieval done right after reading the lesson (short-term memory). */
  lessonWeight: number;
  /** Days since the previous review for a pass to count as spaced. */
  spacedDays: number;
  highConfidence: number;
}

export const DEFAULT_POLICY: Policy = {
  bkt: bkt.DEFAULT_BKT,
  masteryThreshold: 0.85,
  demotionThreshold: 0.6,
  hintPenalty: 0.3,
  minHintWeight: 0.25,
  repeatWeight: 0.5,
  lessonWeight: 0.5,
  spacedDays: 1,
  highConfidence: 0.8,
};

export interface LearnerState {
  memory: Map<string, MemoryState>;
  mastery: Map<string, ConceptMastery>;
  items: Map<string, ItemStats>;
  ability: Map<string, Ability>;
  /** `${sessionId}:${objectiveId}` already answered in that session. */
  sessionSeen: Set<string>;
  /** Same key, when an earlier answer in the session was wrong or helped: later ones are relearning, not proof. */
  sessionFailed: Set<string>;
}

export const emptyState = (): LearnerState => ({ memory: new Map(), mastery: new Map(), items: new Map(), ability: new Map(), sessionSeen: new Set(), sessionFailed: new Set() });

export function newMastery(conceptId: string, policy: Policy = DEFAULT_POLICY): ConceptMastery {
  return {
    conceptId,
    pKnown: policy.bkt.prior,
    stage: "unseen",
    skipped: false,
    seen: false,
    attempts: 0,
    unaidedCorrect: 0,
    checkPassedAt: null,
    spacedPassAt: null,
    transferPassAt: null,
    lastAttemptAt: null,
  };
}

/** How much an answer is believed (invariant 3: only verified, unaided evidence counts in full). */
export function evidenceWeight(a: Attempt, repeatInSession: boolean, policy: Policy = DEFAULT_POLICY): number {
  if (a.solutionRevealed) return 0;
  let w = 1;
  if (a.correct && a.hintsUsed > 0) w = Math.max(policy.minHintWeight, 1 - policy.hintPenalty * a.hintsUsed);
  if (repeatInSession) w *= policy.repeatWeight;
  if (a.context === "lesson") w *= policy.lessonWeight;
  return w;
}

/** Stage is a pure function of the flags and the current estimate, with hysteresis on demotion. */
export function stageOf(m: ConceptMastery, policy: Policy = DEFAULT_POLICY): Stage {
  const wasDemonstrated = m.stage === "demonstrated" || m.stage === "retained" || m.stage === "deep";
  const bar = wasDemonstrated ? policy.demotionThreshold : policy.masteryThreshold;
  if (m.checkPassedAt && m.pKnown >= bar) {
    if (m.spacedPassAt && m.transferPassAt) return "deep";
    if (m.spacedPassAt) return "retained";
    return "demonstrated";
  }
  if (m.attempts > 0) return "practiced";
  return m.seen ? "seen" : "unseen";
}

function settle(m: ConceptMastery, policy: Policy) {
  const next = stageOf(m, policy);
  const fell = (m.stage === "demonstrated" || m.stage === "retained" || m.stage === "deep") && (next === "practiced" || next === "seen" || next === "unseen");
  if (fell) {
    // The estimate collapsed: the earlier proof no longer stands and must be earned again.
    m.checkPassedAt = null;
    m.spacedPassAt = null;
    m.transferPassAt = null;
  }
  m.stage = next;
}

export interface AttemptEffects {
  rating: number | null;
  reviewLog: ReviewLog | null;
  memory: MemoryState | null;
  mastery: ConceptMastery;
  item: ItemStats;
  ability: Ability;
  weight: number;
  unaided: boolean;
  stageBefore: Stage;
}

export function applyAttempt(state: LearnerState, a: Attempt, scheduler: Scheduler, policy: Policy = DEFAULT_POLICY): AttemptEffects {
  const key = a.sessionId ? `${a.sessionId}:${a.objectiveId}` : null;
  const repeat = key != null && state.sessionSeen.has(key);
  if (key) state.sessionSeen.add(key);

  const relearning = key != null && state.sessionFailed.has(key);
  const clean = a.correct && !a.solutionRevealed && a.hintsUsed === 0;
  if (key && !clean) state.sessionFailed.add(key);

  const weight = evidenceWeight(a, repeat, policy);
  // A right answer just after getting the same objective wrong shows short-term memory, not mastery.
  // A second right answer on another variant (a mastery check after a clean review) still counts.
  const unaided = clean && !relearning;

  // --- memory (FSRS): one review per objective per session; the first answer is the honest one (E04)
  let memory = state.memory.get(a.objectiveId) ?? null;
  let reviewLog: ReviewLog | null = null;
  let rating: number | null = null;
  let spacedPass = false;
  const schedules = !repeat && (a.context !== "diagnostic" || unaided);
  if (schedules) {
    const before = memory;
    rating = ratingFor(a);
    const r = scheduler.review(before ?? scheduler.newMemory(a.objectiveId, a.at), rating as never, a.at);
    memory = r.memory;
    reviewLog = r.log;
    state.memory.set(a.objectiveId, memory);
    if (unaided && before?.lastReviewAt && a.context !== "lesson") {
      spacedPass = (a.at.getTime() - before.lastReviewAt.getTime()) / 86_400_000 >= policy.spacedDays;
    }
  }

  // --- concept mastery (BKT + stage)
  const m = state.mastery.get(a.conceptId) ?? newMastery(a.conceptId, policy);
  const stageBefore = m.stage;
  m.attempts += 1;
  m.lastAttemptAt = a.at;
  m.pKnown = bkt.update(m.pKnown, a.correct, policy.bkt, weight, a.guess);
  if (unaided) {
    m.unaidedCorrect += 1;
    if (a.context === "mastery_check" || a.context === "diagnostic" || a.context === "exam") m.checkPassedAt ??= a.at;
    // "Retained" means it survived a gap after being proven, not that practice happened to be a day apart.
    if (spacedPass && m.checkPassedAt && a.at.getTime() > m.checkPassedAt.getTime()) m.spacedPassAt ??= a.at;
    if (a.transfer) m.transferPassAt ??= a.at;
  }
  settle(m, policy);
  state.mastery.set(a.conceptId, m);

  // --- item difficulty and ability (Elo). A revealed solution says nothing about either.
  const item = state.items.get(a.itemId) ?? { itemId: a.itemId, attempts: 0, correct: 0, difficulty: priorDifficulty(a.difficultyPrior ?? 3), confidentWrong: 0, flagged: false };
  const ability = state.ability.get(a.subjectId) ?? { subjectId: a.subjectId, theta: 0, attempts: 0 };
  if (!a.solutionRevealed && !repeat) {
    const e = eloUpdate(ability.theta, ability.attempts, item.difficulty, item.attempts, a.score);
    ability.theta = e.theta;
    ability.attempts += 1;
    item.difficulty = e.difficulty;
    item.attempts += 1;
    if (a.correct) item.correct += 1;
    else if ((a.confidence ?? 0) >= policy.highConfidence) item.confidentWrong += 1;
    // Always wrong, or wrong while sure: more likely a bad key than a bad learner (E26).
    item.flagged = (item.attempts >= 4 && item.correct === 0) || (item.confidentWrong >= 2 && item.correct === 0);
  }
  state.items.set(a.itemId, item);
  state.ability.set(a.subjectId, ability);

  return { rating, reviewLog, memory, mastery: m, item, ability, weight, unaided, stageBefore };
}

export function applyEvent(state: LearnerState, e: LearningEvent, policy: Policy = DEFAULT_POLICY): ConceptMastery {
  const m = state.mastery.get(e.conceptId) ?? newMastery(e.conceptId, policy);
  if (e.type === "lesson_seen") m.seen = true;
  else if (e.type === "concept_skipped") m.skipped = true;
  else if (e.type === "concept_unskipped") m.skipped = false;
  else if (e.type === "prior_set") m.pKnown = Math.min(0.999, Math.max(0.001, e.pKnown));
  settle(m, policy);
  state.mastery.set(e.conceptId, m);
  return m;
}

/** Rebuild the whole derived state from the log. Deterministic for a given scheduler and policy. */
export function replay(attempts: Attempt[], events: LearningEvent[], scheduler: Scheduler, policy: Policy = DEFAULT_POLICY) {
  const state = emptyState();
  const logs: ReviewLog[] = [];
  type Entry = { at: Date; attempt?: Attempt; event?: LearningEvent; seq: number };
  const timeline: Entry[] = [
    ...events.map((event, i) => ({ at: event.at, event, seq: i })),
    ...attempts.map((attempt, i) => ({ at: attempt.at, attempt, seq: events.length + i })),
  ].sort((x, y) => x.at.getTime() - y.at.getTime() || x.seq - y.seq);
  for (const t of timeline) {
    if (t.attempt) {
      const fx = applyAttempt(state, t.attempt, scheduler, policy);
      if (fx.reviewLog) logs.push(fx.reviewLog);
    } else if (t.event) applyEvent(state, t.event, policy);
  }
  return { state, logs };
}
