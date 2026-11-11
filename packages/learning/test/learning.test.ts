import { beforeAll, describe, expect, it } from "vitest";
import {
  applyAttempt,
  applyEvent,
  bkt,
  buildSession,
  calibration,
  createScheduler,
  diagnosticResult,
  elo,
  emptyState,
  evidenceWeight,
  forecastLoad,
  interleave,
  isUnlocked,
  nextConcept,
  planStudy,
  Rating,
  ratingFor,
  recordAnswer,
  replay,
  retentionReport,
  startDiagnostic,
  topoOrder,
  type Attempt,
  type ConceptNode,
  type LearningEvent,
  type ObjectiveInfo,
  type Scheduler,
} from "../src";

const DAY = 86_400_000;
const T0 = new Date("2026-01-01T09:00:00Z");
const at = (days: number) => new Date(T0.getTime() + days * DAY);

let n = 0;
function attempt(over: Partial<Attempt> = {}): Attempt {
  n += 1;
  return {
    id: `a${n}`,
    at: T0,
    sessionId: `s${n}`,
    subjectId: "sub",
    conceptId: "c1",
    objectiveId: "o1",
    itemId: "i1",
    context: "practice",
    score: 1,
    correct: true,
    confidence: 0.7,
    hintsUsed: 0,
    solutionRevealed: false,
    latencyMs: 5000,
    transfer: false,
    ...over,
  };
}

/** Deterministic random numbers for the simulations. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let scheduler: Scheduler;
beforeAll(async () => {
  scheduler = await createScheduler({ desiredRetention: 0.9 });
});

describe("scheduler", () => {
  it("maps answers to ratings without letting help or fluency inflate intervals", () => {
    expect(ratingFor(attempt({ correct: false, score: 0 }))).toBe(Rating.Again);
    expect(ratingFor(attempt({ solutionRevealed: true }))).toBe(Rating.Again);
    expect(ratingFor(attempt({ hintsUsed: 1 }))).toBe(Rating.Hard);
    expect(ratingFor(attempt({ score: 0.8 }))).toBe(Rating.Hard);
    expect(ratingFor(attempt({ confidence: 0.7 }))).toBe(Rating.Good);
    expect(ratingFor(attempt({ confidence: 0.95 }))).toBe(Rating.Easy);
    expect(ratingFor(attempt({ confidence: null }))).toBe(Rating.Good);
  });

  it("schedules the next review at the desired retention", () => {
    let m = scheduler.newMemory("o", T0);
    expect(scheduler.retrievability(m, T0)).toBe(0);
    m = scheduler.review(m, Rating.Good, T0).memory;
    expect(m.dueAt.getTime()).toBeGreaterThan(T0.getTime() + DAY);
    expect(scheduler.retrievability(m, m.dueAt)).toBeCloseTo(0.9, 2);
    expect(scheduler.retrievability(m, T0)).toBeGreaterThan(0.99);
  });

  it("grows intervals on success, shrinks them on a lapse, and can undo a review", () => {
    let m = scheduler.review(scheduler.newMemory("o", T0), Rating.Good, T0).memory;
    const first = m.scheduledDays;
    const second = scheduler.review(m, Rating.Good, m.dueAt);
    expect(second.memory.scheduledDays).toBeGreaterThan(first);
    const lapse = scheduler.review(second.memory, Rating.Again, second.memory.dueAt);
    expect(lapse.memory.scheduledDays).toBeLessThan(second.memory.scheduledDays);
    expect(lapse.memory.lapses).toBe(1);
    const undone = scheduler.rollback(lapse.memory, lapse.log);
    expect(undone.stability).toBeCloseTo(second.memory.stability, 6);
    expect(undone.dueAt.getTime()).toBe(second.memory.dueAt.getTime());
  });

  it("a higher desired retention means shorter intervals", async () => {
    const strict = await createScheduler({ desiredRetention: 0.95 });
    const a = scheduler.review(scheduler.newMemory("o", T0), Rating.Good, T0).memory;
    const b = strict.review(strict.newMemory("o", T0), Rating.Good, T0).memory;
    expect(b.scheduledDays).toBeLessThan(a.scheduledDays);
  });
});

describe("bkt", () => {
  it("rises with right answers and falls with wrong ones", () => {
    const up = bkt.update(0.4, true);
    const down = bkt.update(0.4, false);
    expect(up).toBeGreaterThan(0.4);
    expect(down).toBeLessThan(0.4);
  });
  it("weights evidence: zero weight changes nothing, partial weight moves less", () => {
    expect(bkt.update(0.4, true, bkt.DEFAULT_BKT, 0)).toBeCloseTo(0.4, 6);
    const full = bkt.update(0.4, true);
    const half = bkt.update(0.4, true, bkt.DEFAULT_BKT, 0.5);
    expect(half).toBeGreaterThan(0.4);
    expect(half).toBeLessThan(full);
  });
  it("trusts a right answer more when guessing is unlikely", () => {
    expect(bkt.update(0.3, true, bkt.DEFAULT_BKT, 1, 0.02)).toBeGreaterThan(bkt.update(0.3, true, bkt.DEFAULT_BKT, 1, 0.5));
  });
  it("stays inside (0,1) and predicts correctness between guess and 1-slip", () => {
    let p = 0.2;
    for (let i = 0; i < 50; i++) p = bkt.update(p, true);
    expect(p).toBeLessThan(1);
    for (let i = 0; i < 50; i++) p = bkt.update(p, false);
    expect(p).toBeGreaterThan(0);
    expect(bkt.predictCorrect(0)).toBeCloseTo(bkt.DEFAULT_BKT.guess);
    expect(bkt.predictCorrect(1)).toBeCloseTo(1 - bkt.DEFAULT_BKT.slip);
  });
});

describe("elo", () => {
  it("moves ability and difficulty in opposite directions and slows down with evidence", () => {
    const r = elo.eloUpdate(0, 0, 0, 0, 1);
    expect(r.theta).toBeGreaterThan(0);
    expect(r.difficulty).toBeLessThan(0);
    expect(elo.kFactor(50)).toBeLessThan(elo.kFactor(0));
    expect(elo.expected(1, 0)).toBeGreaterThan(0.5);
    expect(elo.priorDifficulty(5)).toBeGreaterThan(elo.priorDifficulty(1));
  });
});

describe("evidence and mastery", () => {
  it("a revealed solution is a lapse for memory and no evidence of knowing", () => {
    const s = emptyState();
    const fx = applyAttempt(s, attempt({ solutionRevealed: true, correct: true }), scheduler);
    expect(fx.weight).toBe(0);
    expect(fx.rating).toBe(Rating.Again);
    expect(fx.mastery.pKnown).toBeCloseTo(bkt.DEFAULT_BKT.prior, 6);
    expect(fx.unaided).toBe(false);
    expect(fx.item.attempts).toBe(0);
  });

  it("hints reduce the weight but never below the floor", () => {
    expect(evidenceWeight(attempt({ hintsUsed: 1 }), false)).toBeCloseTo(0.7);
    expect(evidenceWeight(attempt({ hintsUsed: 9 }), false)).toBeCloseTo(0.25);
    expect(evidenceWeight(attempt({ correct: false, hintsUsed: 2 }), false)).toBe(1);
    expect(evidenceWeight(attempt({ context: "lesson" }), false)).toBeCloseTo(0.5);
  });

  it("only the first answer of a session reaches the scheduler", () => {
    const s = emptyState();
    const a = applyAttempt(s, attempt({ sessionId: "S", correct: false, score: 0 }), scheduler);
    const b = applyAttempt(s, attempt({ sessionId: "S" }), scheduler);
    expect(a.reviewLog).not.toBeNull();
    expect(b.reviewLog).toBeNull();
    expect(b.unaided).toBe(false);
    // After a clean first answer, a second clean one in the session is still unaided evidence.
    applyAttempt(s, attempt({ sessionId: "S2", objectiveId: "o9" }), scheduler);
    const again = applyAttempt(s, attempt({ sessionId: "S2", objectiveId: "o9", context: "mastery_check" }), scheduler);
    expect(again.unaided).toBe(true);
    expect(again.reviewLog).toBeNull();
    expect(again.weight).toBeCloseTo(0.5);
    expect(s.memory.get("o1")!.reps).toBe(1);
  });

  it("practice alone never demonstrates a concept; an unaided check does", () => {
    const s = emptyState();
    for (let i = 0; i < 12; i++) applyAttempt(s, attempt({ at: at(i), guess: 0.05 }), scheduler);
    const m = s.mastery.get("c1")!;
    expect(m.pKnown).toBeGreaterThan(0.85);
    expect(m.stage).toBe("practiced");
    const hinted = applyAttempt(s, attempt({ at: at(13), context: "mastery_check", hintsUsed: 1 }), scheduler);
    expect(hinted.mastery.stage).toBe("practiced");
    const passed = applyAttempt(s, attempt({ at: at(14), context: "mastery_check" }), scheduler);
    expect(["demonstrated", "retained"]).toContain(passed.mastery.stage);
  });

  it("goes demonstrated → retained → deep only with spaced and transfer passes", () => {
    const s = emptyState();
    applyEvent(s, { type: "prior_set", at: T0, conceptId: "c1", pKnown: 0.9 });
    const check = applyAttempt(s, attempt({ at: T0, context: "mastery_check" }), scheduler);
    expect(check.mastery.stage).toBe("demonstrated");
    const sameDay = applyAttempt(s, attempt({ at: new Date(T0.getTime() + 3600_000), context: "review" }), scheduler);
    expect(sameDay.mastery.stage).toBe("demonstrated");
    const spaced = applyAttempt(s, attempt({ at: at(3), context: "review" }), scheduler);
    expect(spaced.mastery.stage).toBe("retained");
    const transfer = applyAttempt(s, attempt({ at: at(6), context: "review", transfer: true, objectiveId: "o2" }), scheduler);
    expect(transfer.mastery.stage).toBe("deep");
  });

  it("loses the proof when the estimate collapses", () => {
    const s = emptyState();
    applyEvent(s, { type: "prior_set", at: T0, conceptId: "c1", pKnown: 0.9 });
    applyAttempt(s, attempt({ at: T0, context: "mastery_check" }), scheduler);
    let last = s.mastery.get("c1")!;
    for (let i = 1; i <= 6; i++) last = applyAttempt(s, attempt({ at: at(i), correct: false, score: 0, guess: 0.05 }), scheduler).mastery;
    expect(last.stage).toBe("practiced");
    expect(last.checkPassedAt).toBeNull();
  });

  it("skipped is never known, and seen is not practiced", () => {
    const s = emptyState();
    const seen = applyEvent(s, { type: "lesson_seen", at: T0, conceptId: "c1" });
    expect(seen.stage).toBe("seen");
    const skipped = applyEvent(s, { type: "concept_skipped", at: T0, conceptId: "c1" });
    expect(skipped.skipped).toBe(true);
    expect(skipped.stage).toBe("seen");
    expect(skipped.pKnown).toBeCloseTo(bkt.DEFAULT_BKT.prior, 6);
  });

  it("a wrong diagnostic answer does not create a card; a right one does", () => {
    const s = emptyState();
    applyAttempt(s, attempt({ context: "diagnostic", correct: false, score: 0 }), scheduler);
    expect(s.memory.has("o1")).toBe(false);
    applyAttempt(s, attempt({ context: "diagnostic", objectiveId: "o2" }), scheduler);
    expect(s.memory.has("o2")).toBe(true);
  });

  it("flags items that are always wrong or wrong with confidence", () => {
    const s = emptyState();
    let fx = applyAttempt(s, attempt({ correct: false, score: 0, confidence: 0.9 }), scheduler);
    expect(fx.item.flagged).toBe(false);
    fx = applyAttempt(s, attempt({ correct: false, score: 0, confidence: 0.9 }), scheduler);
    expect(fx.item.flagged).toBe(true);
    expect(fx.item.difficulty).toBeGreaterThan(0);
  });
});

describe("replay", () => {
  it("rebuilds exactly the state the live path produced, whatever the input order", () => {
    const random = rng(7);
    const attempts: Attempt[] = [];
    const events: LearningEvent[] = [{ type: "lesson_seen", at: at(0), conceptId: "c1" }, { type: "concept_skipped", at: at(2), conceptId: "c3" }];
    for (let i = 0; i < 80; i++) {
      const c = 1 + Math.floor(random() * 3);
      attempts.push(
        attempt({
          at: new Date(T0.getTime() + i * 0.37 * DAY),
          sessionId: `s${Math.floor(i / 5)}`,
          conceptId: `c${c}`,
          objectiveId: `o${c}-${Math.floor(random() * 3)}`,
          itemId: `i${c}-${Math.floor(random() * 6)}`,
          correct: random() > 0.3,
          hintsUsed: random() > 0.8 ? 1 : 0,
          solutionRevealed: random() > 0.95,
          confidence: random(),
          context: random() > 0.85 ? "mastery_check" : "practice",
          transfer: random() > 0.9,
        }),
      );
    }
    for (const a of attempts) a.score = a.correct ? 1 : 0;

    const live = emptyState();
    const liveLogs = [];
    const timeline = [...events.map((e) => ({ at: e.at, e })), ...attempts.map((a) => ({ at: a.at, a }))].sort((x, y) => x.at.getTime() - y.at.getTime());
    for (const t of timeline) {
      if ("a" in t && t.a) {
        const fx = applyAttempt(live, t.a, scheduler);
        if (fx.reviewLog) liveLogs.push(fx.reviewLog);
      } else if ("e" in t && t.e) applyEvent(live, t.e);
    }

    const shuffled = [...attempts].reverse();
    const rebuilt = replay(shuffled, events, scheduler);
    expect([...rebuilt.state.memory.entries()].sort()).toEqual([...live.memory.entries()].sort());
    expect([...rebuilt.state.mastery.entries()].sort()).toEqual([...live.mastery.entries()].sort());
    expect([...rebuilt.state.items.entries()].sort()).toEqual([...live.items.entries()].sort());
    expect(rebuilt.logs.length).toBe(liveLogs.length);
  });
});

const GRAPH: ConceptNode[] = [
  { id: "a", prerequisites: [] },
  { id: "b", prerequisites: ["a"] },
  { id: "c", prerequisites: ["b"] },
  { id: "d", prerequisites: ["a"] },
  { id: "e", prerequisites: ["c", "d"] },
];
const OBJECTIVES: ObjectiveInfo[] = GRAPH.flatMap((c) => [0, 1].map((i) => ({ id: `${c.id}${i}`, conceptId: c.id, order: i })));

describe("selector", () => {
  it("orders concepts with prerequisites first and survives cycles", () => {
    const order = topoOrder(GRAPH);
    expect(order.indexOf("a")).toBeLessThan(order.indexOf("b"));
    expect(order.indexOf("d")).toBeLessThan(order.indexOf("e"));
    expect(topoOrder([{ id: "x", prerequisites: ["y"] }, { id: "y", prerequisites: ["x"] }]).sort()).toEqual(["x", "y"]);
  });

  it("offers only unlocked concepts and blocks new material by concept", () => {
    const s = emptyState();
    const q = buildSession(GRAPH, OBJECTIVES, s, scheduler, { now: T0, budgetMinutes: 30, maxNew: 10 });
    expect(q.every((e) => e.kind === "new" && e.conceptId === "a")).toBe(true);
    expect(q.map((e) => e.objectiveId)).toEqual(["a0", "a1"]);
    expect(isUnlocked(GRAPH[1]!, s.mastery)).toBe(false);
  });

  it("unlocks dependants after an unaided check, and treats a skip as the learner's choice", () => {
    const s = emptyState();
    applyEvent(s, { type: "prior_set", at: T0, conceptId: "a", pKnown: 0.9 });
    for (const o of ["a0", "a1"]) applyAttempt(s, attempt({ conceptId: "a", objectiveId: o, context: "mastery_check", at: T0 }), scheduler);
    const q = buildSession(GRAPH, OBJECTIVES, s, scheduler, { now: T0, budgetMinutes: 60, maxNew: 10, maxNewConcepts: 5 });
    const concepts = new Set(q.filter((e) => e.kind === "new").map((e) => e.conceptId));
    expect(concepts).toEqual(new Set(["b", "d"]));
    applyEvent(s, { type: "concept_skipped", at: T0, conceptId: "b" });
    const q2 = buildSession(GRAPH, OBJECTIVES, s, scheduler, { now: T0, budgetMinutes: 60, maxNew: 10, maxNewConcepts: 5 });
    const c2 = new Set(q2.filter((e) => e.kind === "new").map((e) => e.conceptId));
    expect(c2.has("b")).toBe(false);
    expect(c2.has("c")).toBe(true);
    expect(s.mastery.get("b")!.stage).not.toBe("demonstrated");
  });

  it("puts due reviews first, most forgotten first, and respects the budget", () => {
    const s = emptyState();
    applyEvent(s, { type: "prior_set", at: T0, conceptId: "a", pKnown: 0.9 });
    applyAttempt(s, attempt({ conceptId: "a", objectiveId: "a0", context: "mastery_check", at: T0 }), scheduler);
    applyAttempt(s, attempt({ conceptId: "a", objectiveId: "a1", context: "practice", at: at(5) }), scheduler);
    const later = at(60);
    const q = buildSession(GRAPH, OBJECTIVES, s, scheduler, { now: later, budgetMinutes: 30, maxNew: 4 });
    expect(q[0]!.kind).toBe("review");
    expect(q[0]!.objectiveId).toBe("a0");
    expect(q[0]!.detail.retrievability!).toBeLessThan(q[1]!.detail.retrievability!);
    const tiny = buildSession(GRAPH, OBJECTIVES, s, scheduler, { now: later, budgetMinutes: 1, maxNew: 4 });
    expect(tiny.reduce((t, e) => t + e.estMinutes, 0)).toBeLessThanOrEqual(1);
    expect(q.every((e) => e.evidence.length > 0)).toBe(true);
  });

  it("asks for a mastery check when the estimate is high but unproven", () => {
    const s = emptyState();
    for (let i = 0; i < 12; i++) applyAttempt(s, attempt({ conceptId: "a", objectiveId: "a0", at: at(i), guess: 0.05 }), scheduler);
    const q = buildSession(GRAPH, OBJECTIVES, s, scheduler, { now: at(12), budgetMinutes: 30, maxNew: 0 });
    expect(q.some((e) => e.kind === "mastery_check" && e.conceptId === "a")).toBe(true);
  });

  it("interleaves so that neighbours come from different concepts when possible", () => {
    const mixed = interleave(["a", "a", "a", "b", "b", "c"].map((conceptId, i) => ({ conceptId, i })));
    expect(mixed.length).toBe(6);
    for (let i = 1; i < mixed.length; i++) expect(mixed[i]!.conceptId).not.toBe(mixed[i - 1]!.conceptId);
  });
});

describe("diagnostic", () => {
  it("places a learner who knows the first half of a chain in few questions", () => {
    const chain: ConceptNode[] = Array.from({ length: 12 }, (_, i) => ({ id: `k${i}`, prerequisites: i ? [`k${i - 1}`] : [] }));
    const knows = (id: string) => Number(id.slice(1)) < 6;
    let s = startDiagnostic(chain, { maxQuestions: 12 });
    let asked = 0;
    for (let c = nextConcept(chain, s); c; c = nextConcept(chain, s)) {
      s = recordAnswer(chain, s, c, knows(c));
      asked += 1;
    }
    const r = diagnosticResult(s);
    expect(asked).toBeLessThanOrEqual(5);
    expect(r.likelyKnown.sort()).toEqual(["k0", "k1", "k2", "k3", "k4", "k5"]);
    expect(r.likelyUnknown.length).toBe(6);
  });
  it("stops at the question limit", () => {
    const flat: ConceptNode[] = Array.from({ length: 20 }, (_, i) => ({ id: `f${i}`, prerequisites: [] }));
    let s = startDiagnostic(flat, { maxQuestions: 3 });
    let asked = 0;
    for (let c = nextConcept(flat, s); c; c = nextConcept(flat, s)) (s = recordAnswer(flat, s, c, true)), (asked += 1);
    expect(asked).toBe(3);
  });
});

describe("planner", () => {
  const monday = new Date("2026-01-05T00:00:00Z");
  it("spreads material before the deadline on study days only", () => {
    const p = planStudy({ today: monday, deadline: new Date("2026-01-30T00:00:00Z"), remainingNew: 40, dailyMinutes: 40, studyWeekdays: [1, 2, 3, 4, 5] });
    expect(p.feasible).toBe(true);
    expect(p.days.reduce((t, d) => t + d.newCount, 0)).toBe(40);
    expect(p.days.every((d) => ![0, 6].includes(new Date(d.date).getUTCDay()))).toBe(true);
    expect(p.newPerDay).toBeLessThanOrEqual(p.capacityPerDay);
  });
  it("says so when it does not fit", () => {
    const p = planStudy({ today: monday, deadline: new Date("2026-01-09T00:00:00Z"), remainingNew: 200, dailyMinutes: 20, studyWeekdays: [] });
    expect(p.feasible).toBe(false);
    expect(p.shortfall).toBeGreaterThan(0);
    expect(p.finishDate).toBeNull();
  });
  it("without a deadline goes at capacity until done", () => {
    const p = planStudy({ today: monday, deadline: null, remainingNew: 25, dailyMinutes: 40, studyWeekdays: [] });
    expect(p.feasible).toBe(true);
    expect(p.newPerDay).toBe(5);
    expect(p.days.length).toBe(5);
  });
});

describe("analytics", () => {
  it("measures calibration and overconfidence", () => {
    const c = calibration([
      { confidence: 0.9, correct: false },
      { confidence: 0.9, correct: true },
      { confidence: 0.1, correct: false },
      { confidence: null, correct: true },
    ]);
    expect(c.n).toBe(3);
    expect(c.bins[4]!.accuracy).toBeCloseTo(0.5);
    expect(c.overconfidence!).toBeGreaterThan(0);
  });
  it("compares predicted and real retention and forecasts the load", () => {
    expect(retentionReport([{ predicted: 0.9, recalled: true }, { predicted: 0.9, recalled: false }]).gap).toBeCloseTo(-0.4);
    expect(retentionReport([]).n).toBe(0);
    const f = forecastLoad([at(-3), at(0), at(2), at(40)], T0, 7);
    expect(f[0]!.count).toBe(2);
    expect(f[2]!.count).toBe(1);
  });
});

describe("synthetic learner", () => {
  it("reviewing when due keeps measured retention near the target", () => {
    const random = rng(42);
    const s = emptyState();
    const objectives = Array.from({ length: 60 }, (_, i) => `obj${i}`);
    let recalled = 0;
    let reviews = 0;
    for (let day = 0; day < 240; day++) {
      const now = at(day);
      for (const [i, o] of objectives.entries()) {
        const mem = s.memory.get(o);
        if (!mem) {
          if (i <= day * 2) applyAttempt(s, attempt({ at: now, sessionId: `d${day}`, objectiveId: o, conceptId: `c${i % 6}`, itemId: `it${i}` }), scheduler);
          continue;
        }
        if (mem.dueAt.getTime() > now.getTime()) continue;
        // The learner forgets exactly as the model predicts; the test checks the pipeline around it.
        const ok = random() < scheduler.retrievability(mem, now);
        reviews += 1;
        if (ok) recalled += 1;
        applyAttempt(s, attempt({ at: now, sessionId: `d${day}`, objectiveId: o, conceptId: `c${i % 6}`, itemId: `it${i}`, correct: ok, score: ok ? 1 : 0, context: "review" }), scheduler);
      }
    }
    expect(reviews).toBeGreaterThan(300);
    const retention = recalled / reviews;
    expect(retention).toBeGreaterThan(0.84);
    expect(retention).toBeLessThan(0.94);
  });
});
