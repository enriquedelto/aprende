import { expect, test, type Page } from "@playwright/test";
import { workerSource } from "../src/lib/code-runner";

/**
 * Pieces that only exist in a real browser: the code runner workers (JavaScript, and Python on
 * Pyodide from the CDN, so this needs network) and the infinite-loop guard. They use the same
 * worker sources the app ships.
 */
async function run(page: Page, language: "python" | "javascript", code: string, tests: { name: string; code: string }[], timeoutMs: number) {
  const { source, module } = workerSource(language);
  return page.evaluate(
    ({ source, module, code, tests, timeoutMs }) =>
      new Promise<{ results?: { name: string; passed: boolean; message?: string }[]; error?: string; timeout?: boolean }>((resolve) => {
        const worker = new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })), module ? { type: "module" } : undefined);
        const timer = setTimeout(() => (worker.terminate(), resolve({ timeout: true })), timeoutMs);
        worker.onmessage = (e) => (clearTimeout(timer), worker.terminate(), resolve(e.data));
        worker.onerror = (e) => (clearTimeout(timer), resolve({ error: e.message || "error del worker" }));
        worker.postMessage({ code, tests });
      }),
    { source, module, code, tests, timeoutMs },
  );
}

test("JavaScript: los tests se ejecutan aislados y un bucle infinito se corta", async ({ page }) => {
  await page.goto("/offline");
  const ok = await run(page, "javascript", "function suma(a, b) { return a + b }", [{ name: "suma", code: "assert(suma(2, 3) === 5)" }, { name: "falla", code: "assert(suma(2, 2) === 5, 'no da 5')" }, { name: "error", code: "noExiste()" }], 5000);
  expect(ok.results).toEqual([{ name: "suma", passed: true }, { name: "falla", passed: false, message: "no da 5" }, expect.objectContaining({ name: "error", passed: false })]);
  const loop = await run(page, "javascript", "while (true) {}", [{ name: "t", code: "assert(true)" }], 1500);
  expect(loop.timeout).toBe(true);
  // The page is still alive after the worker was killed.
  await expect(page.getByRole("heading", { name: "Sin conexión" })).toBeVisible();
});

test("Python: Pyodide carga en un worker de módulo y cada test tiene su propio espacio", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/offline");
  const r = await run(
    page,
    "python",
    "def suma(a, b):\n    return a + b\ncontador = 0",
    [
      { name: "suma", code: "assert suma(2, 3) == 5" },
      { name: "aislado-1", code: "contador += 1\nassert contador == 1" },
      { name: "aislado-2", code: "contador += 1\nassert contador == 1" },
      { name: "falla", code: "assert suma(2, 2) == 5, 'no da 5'" },
    ],
    100_000,
  );
  expect(r.error).toBeUndefined();
  expect(r.results!.map((x) => x.passed)).toEqual([true, true, true, false]);
  expect(r.results![3]!.message).toContain("no da 5");
});
