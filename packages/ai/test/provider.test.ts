import { describe, expect, it } from "vitest";
import { AiError, withRetry, withTimeout } from "../src";

describe("provider guards", () => {
  it("gives up on a stalled call, aborts it and does not retry it", async () => {
    let aborted = false;
    let calls = 0;
    const stalled = (signal: AbortSignal) => {
      calls += 1;
      signal.addEventListener("abort", () => (aborted = true));
      return new Promise<never>(() => undefined);
    };
    const err = await withRetry(() => withTimeout(stalled, undefined, 30), { baseMs: 1 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiError);
    expect((err as AiError).message).toMatch(/no respondió/);
    expect(aborted).toBe(true);
    expect(calls).toBe(1);
  });

  it("passes through a call that finishes in time, and the caller's own cancel", async () => {
    expect(await withTimeout(async () => "ok", undefined, 1000)).toBe("ok");
    const outer = new AbortController();
    let seen = false;
    const p = withTimeout((s) => new Promise((_, reject) => s.addEventListener("abort", () => ((seen = true), reject(new AiError("Cancelado", "aborted"))))), outer.signal, 1000);
    outer.abort();
    await expect(p).rejects.toThrow("Cancelado");
    expect(seen).toBe(true);
  });
});
