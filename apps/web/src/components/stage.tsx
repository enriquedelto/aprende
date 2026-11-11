import { cn } from "@/lib/utils";

export const STAGES = ["unseen", "seen", "practiced", "demonstrated", "retained", "deep"] as const;
export type StageName = (typeof STAGES)[number];

export const STAGE_LABEL: Record<StageName, string> = { unseen: "Sin ver", seen: "Visto", practiced: "Practicado", demonstrated: "Demostrado", retained: "Retenido", deep: "Profundo" };
export const STAGE_HELP: Record<StageName, string> = {
  unseen: "Aún no lo has empezado.",
  seen: "Has leído la lección.",
  practiced: "Has respondido preguntas, pero aún no lo has demostrado sin ayuda.",
  demonstrated: "Lo has resuelto sin ayuda en una comprobación.",
  retained: "Lo recordaste tras un intervalo después de demostrarlo.",
  deep: "Además lo aplicaste en un contexto nuevo.",
};

const color = (s: StageName) => `var(--stage-${s})`;

export function StageDot({ stage, skipped, className }: { stage: StageName; skipped?: boolean; className?: string }) {
  return <span className={cn("inline-block size-3 shrink-0 rounded-full", skipped && "ring-2 ring-ink-3 ring-offset-1 ring-offset-card", className)} style={{ background: skipped ? "transparent" : color(stage) }} aria-hidden />;
}

/** Share of concepts in each stage. Labelled so it reads without relying on colour. */
export function StageBar({ stages }: { stages: Record<StageName, number> }) {
  const total = STAGES.reduce((t, s) => t + (stages[s] ?? 0), 0) || 1;
  const proven = (stages.demonstrated ?? 0) + (stages.retained ?? 0) + (stages.deep ?? 0);
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-paper-2" role="img" aria-label={`${proven} de ${total} conceptos demostrados`}>
        {STAGES.map((s) => (stages[s] ? <div key={s} style={{ width: `${(stages[s] / total) * 100}%`, background: color(s) }} title={`${STAGE_LABEL[s]}: ${stages[s]}`} /> : null))}
      </div>
      <p className="mt-1 text-xs text-ink-2">
        <span className="num">{proven}</span> de <span className="num">{total}</span> conceptos demostrados
      </p>
    </div>
  );
}

export function StageLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
      {STAGES.map((s) => (
        <li key={s} className="flex items-center gap-1.5" title={STAGE_HELP[s]}>
          <StageDot stage={s} /> {STAGE_LABEL[s]}
        </li>
      ))}
    </ul>
  );
}
