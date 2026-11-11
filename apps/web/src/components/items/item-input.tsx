"use client";
/**
 * One input per item type. Each takes the public payload (never the key) and reports the
 * response object that the type's grader expects. Adding a type means adding a case here.
 */
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Play } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { runTests, type TestResult } from "@/lib/code-runner";
import { cn } from "@/lib/utils";

type Opt = { id: string; text: string };
export type ItemResponse = Record<string, unknown>;

interface Props {
  type: string;
  payload: Record<string, unknown>;
  value: ItemResponse | null;
  onChange: (v: ItemResponse) => void;
  disabled?: boolean;
}

/** Stable shuffle so options do not jump between renders but differ between items. */
function shuffled<T>(list: T[], seed: string): T[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    const j = h % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const choice = "flex w-full items-start gap-3 rounded-xl border border-line bg-card px-4 py-3 text-left transition-colors hover:bg-paper-2 disabled:opacity-70";
const chosen = "border-accent bg-accent-soft";

/** True when there is enough of an answer to submit. */
export function isAnswered(type: string, payload: Record<string, unknown>, v: ItemResponse | null): boolean {
  if (!v) return false;
  switch (type) {
    case "mcq":
      return typeof v.choice === "string";
    case "multi":
      return Array.isArray(v.choices) && v.choices.length > 0;
    case "tf":
      return typeof v.value === "boolean";
    case "error":
      return typeof v.line === "number";
    case "order":
      return Array.isArray(v.order);
    case "match":
      return Object.keys((v.pairs as object) ?? {}).length === (payload.left as Opt[]).length;
    case "cloze":
    case "worked":
      return Object.values((v.blanks ?? v.steps ?? {}) as Record<string, string>).some((x) => x.trim());
    case "code":
      return Array.isArray(v.results);
    case "math":
      return String(v.expression ?? "").trim().length > 0;
    default:
      return String(v.text ?? "").trim().length > 0;
  }
}

export function ItemInput({ type, payload, value, onChange, disabled }: Props) {
  const seed = JSON.stringify(payload).slice(0, 80);
  const options = useMemo(() => (Array.isArray(payload.options) ? shuffled(payload.options as Opt[], seed) : []), [payload.options, seed]);

  if (type === "mcq")
    return (
      <div className="space-y-2" role="radiogroup">
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={value?.choice === o.id} disabled={disabled} onClick={() => onChange({ choice: o.id })} className={cn(choice, value?.choice === o.id && chosen)}>
            <Markdown text={o.text} />
          </button>
        ))}
      </div>
    );

  if (type === "multi") {
    const picked = (value?.choices as string[]) ?? [];
    return (
      <div className="space-y-2">
        <p className="text-sm text-ink-2">Marca todas las correctas.</p>
        {options.map((o) => (
          <button key={o.id} type="button" role="checkbox" aria-checked={picked.includes(o.id)} disabled={disabled} onClick={() => onChange({ choices: picked.includes(o.id) ? picked.filter((x) => x !== o.id) : [...picked, o.id] })} className={cn(choice, picked.includes(o.id) && chosen)}>
            <span className={cn("mt-1 size-4 shrink-0 rounded border border-ink-3", picked.includes(o.id) && "border-accent bg-accent")} />
            <Markdown text={o.text} />
          </button>
        ))}
      </div>
    );
  }

  if (type === "tf")
    return (
      <div className="space-y-3">
        <blockquote className="rounded-xl border-l-4 border-mark bg-mark-soft px-4 py-3">
          <Markdown text={String(payload.statement)} />
        </blockquote>
        <div className="flex gap-2">
          {[true, false].map((b) => (
            <button key={String(b)} type="button" disabled={disabled} aria-pressed={value?.value === b} onClick={() => onChange({ ...value, value: b })} className={cn(choice, "justify-center font-medium", value?.value === b && chosen)}>
              {b ? "Verdadero" : "Falso"}
            </button>
          ))}
        </div>
        <Textarea aria-label="Justificación" placeholder="¿Por qué? (opcional, se compara con la explicación)" disabled={disabled} value={String(value?.justification ?? "")} onChange={(e) => onChange({ ...value, justification: e.target.value })} />
      </div>
    );

  if (type === "cloze") {
    const blanks = (value?.blanks as Record<string, string>) ?? {};
    const parts = String(payload.text).split(/(\{\{[\w-]+\}\})/g);
    return (
      <p className="leading-loose">
        {parts.map((p, i) => {
          const m = p.match(/^\{\{([\w-]+)\}\}$/);
          if (!m) return <span key={i}>{p}</span>;
          return <input key={i} aria-label={`Hueco ${m[1]}`} disabled={disabled} value={blanks[m[1]!] ?? ""} onChange={(e) => onChange({ blanks: { ...blanks, [m[1]!]: e.target.value } })} className="mx-1 inline-block h-9 w-36 rounded-lg border border-line bg-card px-2 align-baseline focus:border-accent focus:outline-none" autoCapitalize="off" autoComplete="off" />;
        })}
      </p>
    );
  }

  if (type === "short" || type === "numeric")
    return (
      <div className="flex items-center gap-2">
        <Input aria-label="Tu respuesta" autoFocus autoComplete="off" autoCapitalize="off" inputMode={type === "numeric" ? "decimal" : "text"} placeholder={type === "numeric" ? "Número, con unidad si hace falta" : "Tu respuesta"} disabled={disabled} value={String(value?.text ?? "")} onChange={(e) => onChange({ text: e.target.value })} />
        {payload.unitHint ? <span className="shrink-0 text-ink-2">{String(payload.unitHint)}</span> : null}
      </div>
    );

  if (type === "math")
    return (
      <div className="space-y-1">
        <Input aria-label="Tu expresión" autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false} className="font-mono" placeholder="Por ejemplo: 3x^2 + 2" disabled={disabled} value={String(value?.expression ?? "")} onChange={(e) => onChange({ expression: e.target.value })} />
        <p className="text-xs text-ink-3">Se acepta cualquier forma equivalente. Usa ^ para potencias y * para multiplicar.</p>
      </div>
    );

  if (type === "explain")
    return <Textarea aria-label="Tu explicación" autoFocus className="min-h-40" placeholder="Explícalo como se lo contarías a alguien que no lo conoce." disabled={disabled} value={String(value?.text ?? "")} onChange={(e) => onChange({ text: e.target.value })} />;

  if (type === "order") return <OrderInput items={payload.items as Opt[]} seed={seed} value={value} onChange={onChange} disabled={disabled} />;

  if (type === "match") {
    const pairs = (value?.pairs as Record<string, string>) ?? {};
    const right = shuffled(payload.right as Opt[], seed);
    return (
      <div className="space-y-2">
        {(payload.left as Opt[]).map((l) => (
          <div key={l.id} className="grid items-center gap-2 sm:grid-cols-2">
            <div className="rounded-xl bg-paper-2 px-3 py-2">{l.text}</div>
            <Select aria-label={`Pareja de ${l.text}`} disabled={disabled} value={pairs[l.id] ?? ""} onChange={(e) => onChange({ pairs: { ...pairs, [l.id]: e.target.value } })}>
              <option value="">Elige…</option>
              {right.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.text}
                </option>
              ))}
            </Select>
          </div>
        ))}
      </div>
    );
  }

  if (type === "worked") {
    const steps = (value?.steps as Record<string, string>) ?? {};
    return (
      <ol className="space-y-2">
        {(payload.steps as { id: string; text: string; blank?: boolean }[]).map((s, i) => (
          <li key={s.id} className="flex gap-3 rounded-xl border border-line bg-card px-3 py-2">
            <span className="num mt-0.5 text-sm font-semibold text-ink-3">{i + 1}</span>
            <div className="min-w-0 flex-1 space-y-2">
              <Markdown text={s.text} />
              {s.blank ? <Input aria-label={`Paso ${i + 1}`} autoComplete="off" autoCapitalize="off" placeholder="Completa este paso" disabled={disabled} value={steps[s.id] ?? ""} onChange={(e) => onChange({ steps: { ...steps, [s.id]: e.target.value } })} /> : null}
            </div>
          </li>
        ))}
      </ol>
    );
  }

  if (type === "error")
    return (
      <div className="space-y-2">
        <p className="text-sm text-ink-2">Toca la línea que contiene el error.</p>
        <div className="overflow-hidden rounded-xl border border-line">
          {(payload.lines as string[]).map((line, i) => (
            <button key={i} type="button" disabled={disabled} aria-pressed={value?.line === i} onClick={() => onChange({ ...value, line: i })} className={cn("flex w-full gap-3 border-b border-line px-3 py-2 text-left last:border-0 hover:bg-paper-2", value?.line === i && "bg-accent-soft")}>
              <span className="num w-5 shrink-0 text-right text-sm text-ink-3">{i + 1}</span>
              <span className="whitespace-pre-wrap font-mono text-sm">{line}</span>
            </button>
          ))}
        </div>
      </div>
    );

  if (type === "code") return <CodeInput payload={payload} value={value} onChange={onChange} disabled={disabled} />;

  return <p className="text-danger">Tipo de pregunta no disponible: {type}</p>;
}

function OrderInput({ items, seed, value, onChange, disabled }: { items: Opt[]; seed: string; value: ItemResponse | null; onChange: (v: ItemResponse) => void; disabled?: boolean }) {
  const initial = useMemo(() => shuffled(items, seed).map((i) => i.id), [items, seed]);
  const order = (value?.order as string[]) ?? initial;
  const byId = new Map(items.map((i) => [i.id, i.text]));
  const move = (i: number, d: number) => {
    const next = [...order];
    [next[i], next[i + d]] = [next[i + d]!, next[i]!];
    onChange({ order: next });
  };
  return (
    <div className="space-y-2">
      {!value ? (
        <Button variant="soft" size="sm" onClick={() => onChange({ order })}>
          Dejar este orden
        </Button>
      ) : null}
      {order.map((id, i) => (
        <div key={id} className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2">
          <span className="num w-5 text-sm font-semibold text-ink-3">{i + 1}</span>
          <span className="min-w-0 flex-1">{byId.get(id)}</span>
          <Button variant="ghost" size="icon-sm" aria-label="Subir" disabled={disabled || i === 0} onClick={() => move(i, -1)}>
            <ArrowUp />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Bajar" disabled={disabled || i === order.length - 1} onClick={() => move(i, 1)}>
            <ArrowDown />
          </Button>
        </div>
      ))}
    </div>
  );
}

function CodeInput({ payload, value, onChange, disabled }: { payload: Record<string, unknown>; value: ItemResponse | null; onChange: (v: ItemResponse) => void; disabled?: boolean }) {
  const [code, setCode] = useState(String(value?.code ?? payload.starter ?? ""));
  const [running, setRunning] = useState(false);
  const results = (value?.results as TestResult[]) ?? null;
  const tests = payload.tests as { name: string; code: string }[];
  const run = async () => {
    setRunning(true);
    const r = await runTests(payload.language as "python" | "javascript", code, tests);
    setRunning(false);
    onChange({ code, results: r });
  };
  return (
    <div className="space-y-3">
      <Textarea aria-label="Tu código" spellCheck={false} autoCapitalize="off" autoCorrect="off" className="min-h-48 font-mono text-sm" disabled={disabled} value={code} onChange={(e) => setCode(e.target.value)} />
      <div className="flex items-center gap-3">
        <Button variant="outline" onClick={run} disabled={disabled || running || !code.trim()}>
          {running ? <Loader2 className="animate-spin" /> : <Play />} Ejecutar los tests
        </Button>
        <span className="text-sm text-ink-2">{payload.language === "python" ? "Python (la primera vez tarda en cargar)" : "JavaScript"}</span>
      </div>
      {results ? (
        <ul className="space-y-1 text-sm">
          {results.map((r) => (
            <li key={r.name} className={r.passed ? "text-ok" : "text-danger"}>
              {r.passed ? "✓" : "✗"} {r.name}
              {r.message ? <span className="text-ink-2"> — {r.message}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** The solution in words, shown only after answering. */
export function solutionText(type: string, payload: Record<string, unknown>, key: Record<string, unknown>): string {
  const text = (list: unknown, id: unknown) => (list as Opt[] | undefined)?.find((o) => o.id === id)?.text ?? String(id);
  switch (type) {
    case "mcq":
      return text(payload.options, key.correct);
    case "multi":
      return (key.correct as string[]).map((id) => text(payload.options, id)).join(" · ");
    case "tf":
      return `${key.value ? "Verdadero" : "Falso"}. ${String(key.why ?? "")}`;
    case "cloze":
      return Object.values(key.blanks as Record<string, string[]>).map((b) => b[0]).join(" · ");
    case "short":
      return (key.accepted as string[])[0] ?? "";
    case "numeric":
      return String(key.value).replace(".", ",") + (payload.unitHint ? ` ${String(payload.unitHint)}` : "");
    case "math":
      return String(key.expression);
    case "order":
      return (key.order as string[]).map((id, i) => `${i + 1}. ${text(payload.items, id)}`).join("\n");
    case "match":
      return Object.entries(key.pairs as Record<string, string>).map(([l, r]) => `${text(payload.left, l)} → ${text(payload.right, r)}`).join("\n");
    case "explain":
      return String(key.modelAnswer ?? "");
    case "worked":
      return Object.values(key.steps as Record<string, { accepted?: string[]; value?: number }>).map((s) => s.accepted?.[0] ?? String(s.value)).join(" · ");
    case "error":
      return `Línea ${Number(key.line) + 1}. ${String(key.why ?? "")}`;
    case "code":
      return "```\n" + String(key.solution ?? "") + "\n```";
    default:
      return "";
  }
}
