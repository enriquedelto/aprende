import { describe, expect, it } from "vitest";
import { checkItem, equivalent, getItemType, gradeItem, guessChance, ItemError, itemTypeIds, itemTypes, normalizeText, parseNumber, registerItemType, scoreRubric, type Graded } from "../src";

const g = (type: string, payload: unknown, key: unknown, response: unknown) => gradeItem(type, payload, key, response) as Graded;

describe("registry", () => {
  it("has the thirteen v1 types, each with metadata", () => {
    expect(itemTypeIds().sort()).toEqual(["cloze", "code", "error", "explain", "match", "math", "mcq", "multi", "numeric", "order", "short", "tf", "worked"]);
    for (const t of itemTypes()) {
      expect(t.label.length).toBeGreaterThan(3);
      expect(t.meta.bloom.length).toBeGreaterThan(0);
    }
    expect(() => getItemType("nope")).toThrow();
    expect(() => registerItemType(getItemType("mcq"))).toThrow();
  });
  it("rejects malformed responses instead of grading them", () => {
    expect(() => gradeItem("mcq", { prompt: "p", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }] }, { correct: "a" }, { nope: 1 })).toThrow(ItemError);
    expect(checkItem("nope", {}, {}).ok).toBe(false);
    expect(checkItem("mcq", { prompt: "" }, {}).ok).toBe(false);
  });
});

describe("text helpers", () => {
  it("ignores case, accents, spacing and trailing punctuation by default", () => {
    expect(normalizeText("  Fotosíntesis. ")).toBe("fotosintesis");
    expect(normalizeText("Él", { accents: true })).toBe("él");
    expect(normalizeText("ADN", { case: true })).toBe("ADN");
    expect(normalizeText("a   b\tc")).toBe("a b c");
  });
  it("parses numbers the way people type them", () => {
    expect(parseNumber("3,5")).toBe(3.5);
    expect(parseNumber("1.234,5")).toBe(1234.5);
    expect(parseNumber("1,234.5")).toBe(1234.5);
    expect(parseNumber("2e3")).toBe(2000);
    expect(parseNumber("1/4")).toBe(0.25);
    expect(parseNumber("−2")).toBe(-2);
    expect(parseNumber("1/0")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
    expect(parseNumber("")).toBeNull();
  });
});

describe("closed types", () => {
  const options = ["a", "b", "c", "d"].map((id) => ({ id, text: id.toUpperCase() }));
  it("mcq: grades, names the misconception, and catches broken items", () => {
    const p = { prompt: "¿?", options };
    const k = { correct: "b", distractors: { a: "confunde causa y efecto" } };
    expect(g("mcq", p, k, { choice: "b" }).correct).toBe(true);
    const wrong = g("mcq", p, k, { choice: "a" });
    expect(wrong.score).toBe(0);
    expect(wrong.misconception).toBe("confunde causa y efecto");
    expect(guessChance("mcq", p)).toBe(0.25);
    expect(checkItem("mcq", p, k).ok).toBe(true);
    expect(checkItem("mcq", p, { correct: "z" }).problems.join()).toMatch(/no existe/);
    expect(checkItem("mcq", { prompt: "p", options: [options[0], { id: "x", text: "a" }, options[2]] }, { correct: "a" }).problems.join()).toMatch(/mismo texto/);
    expect(checkItem("mcq", p, { correct: "b", distractors: { b: "x" } }).ok).toBe(false);
  });
  it("multi: wrong picks cancel right ones", () => {
    const p = { prompt: "¿?", options };
    const k = { correct: ["a", "b"] };
    expect(g("multi", p, k, { choices: ["a", "b"] }).correct).toBe(true);
    expect(g("multi", p, k, { choices: ["a"] }).score).toBe(0.5);
    expect(g("multi", p, k, { choices: ["a", "b", "c", "d"] }).score).toBe(0);
    expect(g("multi", p, k, { choices: ["a", "b", "c"] }).correct).toBe(false);
    expect(checkItem("multi", p, { correct: ["a", "b", "c", "d"] }).ok).toBe(false);
  });
  it("tf, order and match", () => {
    expect(g("tf", { prompt: "p", statement: "s" }, { value: false, why: "w" }, { value: false, justification: "porque" }).correct).toBe(true);
    const items = ["1", "2", "3", "4"].map((id) => ({ id, text: id }));
    const ok = { order: ["1", "2", "3", "4"] };
    expect(g("order", { prompt: "p", items }, ok, { order: ["1", "2", "3", "4"] }).correct).toBe(true);
    expect(g("order", { prompt: "p", items }, ok, { order: ["2", "1", "3", "4"] }).score).toBeCloseTo(5 / 6);
    expect(g("order", { prompt: "p", items }, ok, { order: ["4", "3", "2", "1"] }).score).toBe(0);
    expect(g("order", { prompt: "p", items }, ok, { order: ["1", "2"] }).score).toBe(0);
    expect(checkItem("order", { prompt: "p", items }, { order: ["1", "2", "3", "9"] }).ok).toBe(false);
    const mp = { prompt: "p", left: [{ id: "l1", text: "a" }, { id: "l2", text: "b" }], right: [{ id: "r1", text: "x" }, { id: "r2", text: "y" }] };
    const mk = { pairs: { l1: "r1", l2: "r2" } };
    expect(g("match", mp, mk, { pairs: { l1: "r1", l2: "r1" } }).score).toBe(0.5);
    expect(checkItem("match", mp, { pairs: { l1: "r1" } }).ok).toBe(false);
  });
});

describe("typed answers", () => {
  it("cloze: partial credit per blank, accents optional", () => {
    const p = { prompt: "Completa", text: "La {{a}} produce {{b}}." };
    const k = { blanks: { a: ["fotosíntesis"], b: ["oxígeno", "O2"] } };
    expect(g("cloze", p, k, { blanks: { a: "Fotosintesis", b: "o2" } }).correct).toBe(true);
    const half = g("cloze", p, k, { blanks: { a: "respiración", b: "oxigeno" } });
    expect(half.score).toBe(0.5);
    expect(half.parts![0]).toMatchObject({ id: "a", correct: false, expected: "fotosíntesis" });
    expect(g("cloze", p, { ...k, compare: { accents: true, case: false } }, { blanks: { a: "fotosintesis", b: "O2" } }).score).toBe(0.5);
    expect(checkItem("cloze", { prompt: "p", text: "sin huecos" }, { blanks: {} }).ok).toBe(false);
    expect(checkItem("cloze", p, { blanks: { a: ["x"] } }).problems.join()).toMatch(/b/);
  });
  it("short: accepted forms, empty answers, and rubric fallback", () => {
    const p = { prompt: "Capital de Francia" };
    expect(g("short", p, { accepted: ["París"] }, { text: " paris. " }).correct).toBe(true);
    expect(g("short", p, { accepted: ["París"] }, { text: "Lyon" }).correct).toBe(false);
    expect(g("short", p, { accepted: ["París"], fallback: true, rubric: "r" }, { text: "" }).score).toBe(0);
    expect(gradeItem("short", p, { accepted: ["París"], fallback: true, rubric: "r" }, { text: "la ciudad de la luz" })).toEqual({ status: "pending", reason: "fallback" });
    expect(checkItem("short", p, { accepted: ["x"], fallback: true }).ok).toBe(false);
  });
  it("numeric: tolerance, decimal comma and unit conversion", () => {
    const p = { prompt: "Distancia" };
    const k = { value: 1500, rel: 0.01, units: { m: 1, km: 1000 } };
    expect(g("numeric", p, k, { text: "1500" }).correct).toBe(true);
    expect(g("numeric", p, k, { text: "1,5 km" }).correct).toBe(true);
    expect(g("numeric", p, k, { text: "1510 m" }).correct).toBe(true);
    expect(g("numeric", p, k, { text: "1600" }).correct).toBe(false);
    expect(g("numeric", p, k, { text: "1500 kg" }).correct).toBe(false);
    expect(g("numeric", p, { ...k, requireUnit: true }, { text: "1500" }).correct).toBe(false);
    expect(g("numeric", p, k, { text: "mucho" }).correct).toBe(false);
    expect(g("numeric", p, { value: 0, abs: 0.01 }, { text: "0,005" }).correct).toBe(true);
    expect(g("numeric", p, { value: -2.5 }, { text: "-2,5" }).correct).toBe(true);
    expect(checkItem("numeric", p, { value: 1, requireUnit: true }).ok).toBe(false);
  });
  it("math: equivalence, not string equality", () => {
    expect(equivalent("2*(x+1)", "2x + 2", ["x"])).toBe(true);
    expect(equivalent("x^2 - 1", "(x-1)(x+1)", ["x"])).toBe(true);
    expect(equivalent("sen(x)^2 + cos(x)^2", "1", ["x"])).toBe(true);
    expect(equivalent("x²", "x*x", ["x"])).toBe(true);
    expect(equivalent("x^2", "2x", ["x"])).toBe(false);
    expect(equivalent("x +", "x", ["x"])).toBeNull();
    expect(equivalent("y", "x", ["x"])).toBeNull();
    const p = { prompt: "Deriva x^3", variables: ["x"] };
    expect(g("math", p, { expression: "3x^2" }, { expression: "3*x*x" }).correct).toBe(true);
    expect(g("math", p, { expression: "3x^2" }, { expression: "x^3" }).correct).toBe(false);
    expect(g("math", p, { expression: "3x^2" }, { expression: "" }).correct).toBe(false);
    expect(checkItem("math", p, { expression: "3x^2" }).ok).toBe(true);
    expect(checkItem("math", p, { expression: "3z^2" }).ok).toBe(false);
  });
  it("math: cannot be used to run code", () => {
    expect(equivalent('import({a:1})', "1", [])).toBeNull();
    expect(equivalent('evaluate("1")', "1", [])).toBeNull();
  });
});

describe("constructive types", () => {
  it("explain: waits for the rubric unless there is nothing to grade", () => {
    const p = { prompt: "Explica" };
    const k = { rubric: [{ id: "c1", criterion: "menciona X" }], modelAnswer: "m" };
    expect(g("explain", p, k, { text: "no sé" }).score).toBe(0);
    expect(gradeItem("explain", p, k, { text: "Es el proceso por el que las plantas convierten la luz en energía química" })).toEqual({ status: "pending", reason: "rubric" });
    expect(checkItem("explain", p, { rubric: [{ id: "a", criterion: "x" }, { id: "a", criterion: "y" }], modelAnswer: "m" }).ok).toBe(false);
  });
  it("rubric scoring is arithmetic over frozen criteria", () => {
    const rubric = [{ id: "a", criterion: "x", weight: 2 }, { id: "b", criterion: "y", weight: 1 }, { id: "c", criterion: "z", weight: 1 }];
    const full = scoreRubric(rubric, [{ id: "a", met: 1, quote: "", note: "" }, { id: "b", met: 1, quote: "", note: "" }, { id: "c", met: 1, quote: "", note: "" }]);
    expect(full).toMatchObject({ score: 1, correct: true });
    const partial = scoreRubric(rubric, [{ id: "a", met: 1, quote: "", note: "" }, { id: "b", met: 0.5, quote: "", note: "" }]);
    expect(partial.score).toBeCloseTo(0.625);
    expect(partial.correct).toBe(false);
    expect(scoreRubric(rubric, []).score).toBe(0);
  });
  it("worked: only blanks are graded, text or number", () => {
    const p = { prompt: "Resuelve 2x = 6", steps: [{ id: "s1", text: "Divide entre 2" }, { id: "s2", text: "x = ?", blank: true }, { id: "s3", text: "¿Operación?", blank: true }] };
    const k = { steps: { s2: { value: 3 }, s3: { accepted: ["división", "dividir"] } } };
    expect(g("worked", p, k, { steps: { s2: "3", s3: "Division" } }).correct).toBe(true);
    expect(g("worked", p, k, { steps: { s2: "4", s3: "dividir" } }).score).toBe(0.5);
    expect(checkItem("worked", p, { steps: { s2: { value: 3 } } }).ok).toBe(false);
    expect(checkItem("worked", { prompt: "p", steps: [{ id: "a", text: "a", blank: true }, { id: "b", text: "b", blank: true }] }, { steps: { a: { value: 1 }, b: { value: 2 } } }).ok).toBe(false);
  });
  it("find the error and code", () => {
    const p = { prompt: "p", lines: ["a", "b", "c"] };
    expect(g("error", p, { line: 1, why: "w" }, { line: 1 }).correct).toBe(true);
    expect(g("error", p, { line: 1, why: "w" }, { line: 2 }).correct).toBe(false);
    expect(checkItem("error", p, { line: 5, why: "w" }).ok).toBe(false);
    const cp = { prompt: "suma", language: "python", tests: [{ name: "t1", code: "assert suma(1,2)==3" }, { name: "t2", code: "assert suma(0,0)==0" }] };
    const ck = { solution: "def suma(a,b): return a+b" };
    expect(g("code", cp, ck, { code: "x", results: [{ name: "t1", passed: true }, { name: "t2", passed: true }] }).correct).toBe(true);
    expect(g("code", cp, ck, { code: "x", results: [{ name: "t1", passed: true }] }).score).toBe(0.5);
    expect(g("code", cp, ck, { code: "x", results: [{ name: "otro", passed: true }] }).score).toBe(0);
  });
});
