"use client";
/**
 * Runs learner code against the item tests inside a Web Worker (D10): never on the server, never
 * on the main thread, and killed after a time limit so an infinite loop cannot freeze the page.
 * Python runs on Pyodide loaded from the CDN on first use; JavaScript runs natively.
 */
export interface TestResult {
  name: string;
  passed: boolean;
  message?: string;
}

const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";

const JS_WORKER = `
self.onmessage = (e) => {
  const { code, tests } = e.data;
  const assert = (c, m) => { if (!c) throw new Error(m || "La comprobación no se cumple"); };
  const results = tests.map((t) => {
    try { new Function("assert", code + "\\n" + t.code)(assert); return { name: t.name, passed: true }; }
    catch (err) { return { name: t.name, passed: false, message: String(err && err.message || err) }; }
  });
  self.postMessage({ results });
};`;

const PY_WORKER = `
importScripts("${PYODIDE}pyodide.js");
let ready = null;
self.onmessage = async (e) => {
  const { code, tests } = e.data;
  try {
    ready = ready || loadPyodide({ indexURL: "${PYODIDE}" });
    const py = await ready;
    const results = [];
    for (const t of tests) {
      try {
        const ns = py.globals.get("dict")();
        await py.runPythonAsync(code + "\\n" + t.code, { globals: ns });
        ns.destroy();
        results.push({ name: t.name, passed: true });
      } catch (err) {
        const lines = String(err && err.message || err).trim().split("\\n");
        results.push({ name: t.name, passed: false, message: lines[lines.length - 1] });
      }
    }
    self.postMessage({ results });
  } catch (err) {
    self.postMessage({ error: String(err && err.message || err) });
  }
};`;

export function runTests(language: "python" | "javascript", code: string, tests: { name: string; code: string }[], timeoutMs = language === "python" ? 30_000 : 5_000): Promise<TestResult[]> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([language === "python" ? PY_WORKER : JS_WORKER], { type: "text/javascript" }));
    const worker = new Worker(url);
    const failAll = (message: string) => resolve(tests.map((t) => ({ name: t.name, passed: false, message })));
    const done = () => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
    };
    const timer = setTimeout(() => {
      done();
      failAll("Tiempo agotado: ¿hay un bucle que no termina?");
    }, timeoutMs);
    worker.onmessage = (e: MessageEvent<{ results?: TestResult[]; error?: string }>) => {
      done();
      if (e.data.results) resolve(e.data.results);
      else failAll(e.data.error ?? "No se pudo ejecutar");
    };
    worker.onerror = (e) => {
      done();
      failAll(e.message || "No se pudo ejecutar (¿sin conexión para cargar Python?)");
    };
    worker.postMessage({ code, tests });
  });
}
