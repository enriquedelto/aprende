"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Markdown } from "@/components/markdown";
import { Textarea } from "@/components/ui/input";

export type LessonBlock =
  | { type: "prequestion"; text: string }
  | { type: "text"; markdown: string }
  | { type: "example"; title: string; markdown: string }
  | { type: "worked"; title: string; steps: string[] }
  | { type: "diagram"; mermaid: string; caption: string }
  | { type: "retrieval"; objectiveId: string };

/** Models often wrap the diagram in a ```mermaid fence, which Mermaid does not accept. */
export const mermaidSource = (s: string) =>
  s
    .trim()
    .replace(/^```\s*(mermaid)?\s*\n?/i, "")
    .replace(/\n?```\s*$/, "")
    .trim();

/**
 * Mermaid is loaded only when a lesson has a diagram; a diagram that fails to parse is simply left
 * out. By default Mermaid does not throw on a syntax error: it draws a "Syntax error" diagram into
 * the page. Hence the parse check first and suppressErrorRendering.
 */
function Diagram({ source, caption }: { source: string; caption: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const text = mermaidSource(source);
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict", suppressErrorRendering: true, theme: document.documentElement.classList.contains("dark") ? "dark" : "neutral" });
        if (!text || !(await mermaid.parse(text, { suppressErrors: true }))) throw new Error("diagrama no válido");
        const { svg } = await mermaid.render(`d${id}`, text);
        if (alive && ref.current) ref.current.innerHTML = svg;
      } catch {
        // render() works in a temporary element in <body>; make sure nothing of it is left behind.
        document.getElementById(`d${id}`)?.remove();
        document.getElementById(`dd${id}`)?.remove();
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [source, id]);
  if (failed) return null;
  return (
    <figure className="my-2">
      <div ref={ref} className="overflow-x-auto rounded-xl bg-card p-3 [&_svg]:mx-auto [&_svg]:max-w-full" />
      {caption ? <figcaption className="mt-1 text-center text-sm text-ink-2">{caption}</figcaption> : null}
    </figure>
  );
}

/**
 * A lesson is read once, top to bottom: a question to attempt first (E13), a concrete example,
 * the idea, a worked example. The retrieval blocks are not rendered here: the session asks them
 * right after, which is what makes the lesson stick (E01).
 */
export function LessonView({ title, blocks }: { title: string; blocks: LessonBlock[] }) {
  const [guess, setGuess] = useState("");
  return (
    <article className="prose-lesson mx-auto space-y-4">
      <h1 className="text-3xl font-semibold">{title}</h1>
      {blocks.map((b, i) => {
        if (b.type === "prequestion")
          return (
            <div key={i} className="rounded-card border border-mark bg-mark-soft p-4">
              <p className="text-sm font-semibold uppercase tracking-wide text-ink-2">Antes de leer</p>
              <p className="mt-1 font-medium">{b.text}</p>
              <Textarea aria-label="Tu intento" className="mt-2 min-h-16 bg-card" placeholder="Escribe lo que creas, aunque no lo sepas. Intentarlo primero ayuda a recordar después." value={guess} onChange={(e) => setGuess(e.target.value)} />
            </div>
          );
        if (b.type === "text") return <Markdown key={i} text={b.markdown} />;
        if (b.type === "example")
          return (
            <section key={i} className="rounded-card border border-line bg-card p-4">
              <h2 className="mb-1 text-lg font-semibold">{b.title || "Ejemplo"}</h2>
              <Markdown text={b.markdown} />
            </section>
          );
        if (b.type === "worked")
          return (
            <section key={i} className="rounded-card border border-line bg-card p-4">
              <h2 className="mb-2 text-lg font-semibold">{b.title || "Paso a paso"}</h2>
              <ol className="space-y-2">
                {b.steps.map((s, j) => (
                  <li key={j} className="flex gap-3">
                    <span className="num mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent">{j + 1}</span>
                    <Markdown text={s} />
                  </li>
                ))}
              </ol>
            </section>
          );
        if (b.type === "diagram") return <Diagram key={i} source={b.mermaid} caption={b.caption} />;
        return null;
      })}
    </article>
  );
}
