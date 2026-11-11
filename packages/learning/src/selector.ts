/**
 * Decides what a study session contains and why. Deterministic: the same state gives the same queue.
 * Every entry carries a reason code and the evidence rows behind it, so the UI can explain itself.
 */
import type { Scheduler } from "./scheduler";
import { DEFAULT_POLICY, newMastery, type LearnerState, type Policy } from "./state";
import { stageAtLeast, type ConceptMastery, type ConceptNode } from "./types";

export interface ObjectiveInfo {
  id: string;
  conceptId: string;
  /** Position inside the concept. */
  order: number;
}

export type EntryKind = "review" | "practice" | "new" | "mastery_check" | "transfer";

export interface QueueEntry {
  kind: EntryKind;
  objectiveId: string;
  conceptId: string;
  reason: "due" | "consolidate" | "unlocked" | "ready_for_check" | "transfer_probe";
  /** Numbers the UI shows next to the reason. */
  detail: { retrievability?: number; pKnown?: number; overdueDays?: number };
  /** Rows of docs/evidencia.md that justify this entry. */
  evidence: string[];
  estMinutes: number;
}

export interface SelectorOptions {
  now: Date;
  budgetMinutes: number;
  maxNew: number;
  /** Share of the budget kept for reviews when there is new material waiting. */
  reviewShare?: number;
  minutes?: { review: number; new: number; check: number; transfer: number };
  /** Extra practice per concept that is started but not yet proven. */
  practicePerConcept?: number;
  /** New material comes from at most this many concepts per session (blocked first exposure, E05). */
  maxNewConcepts?: number;
}

const DEFAULT_MINUTES = { review: 0.75, new: 4, check: 2, transfer: 3 };

/** Topological order of concepts (prerequisites first); ties keep the input order. Cycles are broken in input order. */
export function topoOrder(concepts: ConceptNode[]): string[] {
  const byId = new Map(concepts.map((c) => [c.id, c]));
  const done = new Set<string>();
  const visiting = new Set<string>();
  const out: string[] = [];
  const visit = (id: string) => {
    if (done.has(id) || visiting.has(id)) return;
    visiting.add(id);
    for (const p of byId.get(id)?.prerequisites ?? []) if (byId.has(p)) visit(p);
    visiting.delete(id);
    done.add(id);
    out.push(id);
  };
  for (const c of concepts) visit(c.id);
  return out;
}

/** A concept can be started when every prerequisite is demonstrated, or the learner chose to skip it. */
export function isUnlocked(concept: ConceptNode, mastery: Map<string, ConceptMastery>): boolean {
  return concept.prerequisites.every((p) => {
    const m = mastery.get(p);
    return m != null && (m.skipped || stageAtLeast(m.stage, "demonstrated"));
  });
}

/** Spread entries so neighbours come from different concepts, keeping the most forgotten first (E05). */
export function interleave<T extends { conceptId: string }>(entries: T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const e of entries) groups.set(e.conceptId, [...(groups.get(e.conceptId) ?? []), e]);
  const queues = [...groups.values()];
  const out: T[] = [];
  let last: string | null = null;
  while (queues.some((q) => q.length)) {
    // Largest remaining group first avoids ending with a long run of one concept.
    const candidates = queues.filter((q) => q.length).sort((a, b) => b.length - a.length);
    const pick = candidates.find((q) => q[0]!.conceptId !== last) ?? candidates[0]!;
    const e = pick.shift()!;
    out.push(e);
    last = e.conceptId;
  }
  return out;
}

export function buildSession(concepts: ConceptNode[], objectives: ObjectiveInfo[], state: LearnerState, scheduler: Scheduler, opts: SelectorOptions, policy: Policy = DEFAULT_POLICY): QueueEntry[] {
  const minutes = { ...DEFAULT_MINUTES, ...opts.minutes };
  const masteryOf = (id: string) => state.mastery.get(id) ?? newMastery(id, policy);
  const byConcept = new Map<string, ObjectiveInfo[]>();
  for (const o of objectives) byConcept.set(o.conceptId, [...(byConcept.get(o.conceptId) ?? []), o]);
  for (const list of byConcept.values()) list.sort((a, b) => a.order - b.order);
  const order = topoOrder(concepts);
  const conceptById = new Map(concepts.map((c) => [c.id, c]));

  // 1. Reviews that are due, most forgotten first.
  const due: QueueEntry[] = [];
  for (const o of objectives) {
    const mem = state.memory.get(o.id);
    if (!mem || mem.dueAt.getTime() > opts.now.getTime() || masteryOf(o.conceptId).skipped) continue;
    due.push({
      kind: "review",
      objectiveId: o.id,
      conceptId: o.conceptId,
      reason: "due",
      detail: { retrievability: scheduler.retrievability(mem, opts.now), overdueDays: (opts.now.getTime() - mem.dueAt.getTime()) / 86_400_000 },
      evidence: ["E01", "E03", "E05"],
      estMinutes: minutes.review,
    });
  }
  due.sort((a, b) => (a.detail.retrievability ?? 0) - (b.detail.retrievability ?? 0));

  // 1b. Concepts already started but not proven: practise them towards the check instead of waiting
  //     for their reviews to fall due, which could take weeks (E04, E14).
  const dueIds = new Set(due.map((d) => d.objectiveId));
  const consolidate: QueueEntry[] = [];
  for (const id of order) {
    const m = masteryOf(id);
    if (m.skipped || m.attempts === 0 || m.checkPassedAt || m.pKnown >= policy.masteryThreshold) continue;
    const candidates = (byConcept.get(id) ?? [])
      .filter((o) => state.memory.has(o.id) && !dueIds.has(o.id))
      .sort((a, b) => scheduler.retrievability(state.memory.get(a.id)!, opts.now) - scheduler.retrievability(state.memory.get(b.id)!, opts.now));
    for (const o of candidates.slice(0, opts.practicePerConcept ?? 2)) {
      consolidate.push({ kind: "practice", objectiveId: o.id, conceptId: id, reason: "consolidate", detail: { pKnown: m.pKnown }, evidence: ["E04", "E14"], estMinutes: minutes.review });
    }
  }

  // 2. Concepts whose estimate is high but that were never proven without help.
  const checks: QueueEntry[] = [];
  for (const id of order) {
    const m = masteryOf(id);
    const first = byConcept.get(id)?.[0];
    if (!first || m.skipped || m.checkPassedAt || m.attempts === 0 || m.pKnown < policy.masteryThreshold) continue;
    checks.push({ kind: "mastery_check", objectiveId: first.id, conceptId: id, reason: "ready_for_check", detail: { pKnown: m.pKnown }, evidence: ["E14", "E16"], estMinutes: minutes.check });
  }

  // 3. New objectives from unlocked concepts, in curriculum order, blocked by concept.
  const fresh: QueueEntry[] = [];
  const newConcepts = new Set<string>();
  for (const id of order) {
    if (fresh.length >= opts.maxNew) break;
    const c = conceptById.get(id)!;
    const m = masteryOf(id);
    if (m.skipped || !isUnlocked(c, state.mastery)) continue;
    const pending = (byConcept.get(id) ?? []).filter((o) => !state.memory.has(o.id));
    if (!pending.length) continue;
    if (!newConcepts.has(id) && newConcepts.size >= (opts.maxNewConcepts ?? 2)) break;
    newConcepts.add(id);
    for (const o of pending) {
      if (fresh.length >= opts.maxNew) break;
      fresh.push({ kind: "new", objectiveId: o.id, conceptId: id, reason: "unlocked", detail: { pKnown: m.pKnown }, evidence: ["E07", "E13", "E14"], estMinutes: minutes.new });
    }
  }

  // 4. One transfer probe for a concept that is retained but not yet deep.
  const transfer: QueueEntry[] = [];
  for (const id of order) {
    const m = masteryOf(id);
    const first = byConcept.get(id)?.[0];
    if (first && !m.skipped && m.stage === "retained") {
      transfer.push({ kind: "transfer", objectiveId: first.id, conceptId: id, reason: "transfer_probe", detail: { pKnown: m.pKnown }, evidence: ["E18"], estMinutes: minutes.transfer });
      break;
    }
  }

  // 5. Fit the budget: reviews first, but leave room for new material so the backlog never starves progress.
  const hasOther = fresh.length + checks.length + consolidate.length > 0;
  const reviewBudget = opts.budgetMinutes * (hasOther ? (opts.reviewShare ?? 0.6) : 1);
  let used = 0;
  const take = (list: QueueEntry[], limit: number) => {
    const out: QueueEntry[] = [];
    for (const e of list) {
      if (used + e.estMinutes > limit) break;
      used += e.estMinutes;
      out.push(e);
    }
    return out;
  };
  const reviews = take(due, reviewBudget);
  const pickedPractice = take(consolidate, opts.budgetMinutes);
  const pickedChecks = take(checks, opts.budgetMinutes);
  const pickedNew = take(fresh, opts.budgetMinutes);
  const pickedTransfer = take(transfer, opts.budgetMinutes);
  const moreReviews = take(due.slice(reviews.length), opts.budgetMinutes);

  // Warm up with interleaved retrieval, then prove, then learn new material in a block, then transfer.
  return [...interleave([...reviews, ...moreReviews, ...pickedPractice]), ...pickedChecks, ...pickedNew, ...pickedTransfer];
}
