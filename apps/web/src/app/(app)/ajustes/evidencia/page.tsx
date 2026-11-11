import Link from "next/link";
import { EVIDENCE, FEATURES } from "@aprende/core";
import { PageHeader, Section } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Evidencia" };

const tone = (c: string) => (c.startsWith("A") ? "ok" : c.startsWith("B") ? "accent" : "warn") as "ok" | "accent" | "warn";

export default function EvidencePage() {
  const byId = new Map(EVIDENCE.map((e) => [e.id, e]));
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/ajustes" className="text-accent hover:underline">
          ← Ajustes
        </Link>
      </p>
      <PageHeader title="Por qué funciona así" subtitle="Cada decisión de diseño que afecta a cómo aprendes, con el estudio que la respalda y lo sólido que es." />
      <div className="mb-6 max-w-prose space-y-2 text-sm text-ink-2">
        <p>
          Confianza <strong>A</strong>: metaanálisis o ensayos replicados. <strong>B</strong>: sólida con matices. <strong>C</strong>: prometedora, se trata como experimental.
        </p>
        <p>Se ha comprobado que cada referencia existe y trata de lo que se dice (datos de Crossref), pero no se citan tamaños de efecto: no se han leído los artículos completos. Los resultados de laboratorio o de aula no garantizan el mismo efecto aquí, y esta aplicación no ha sido evaluada en ningún estudio.</p>
      </div>

      <Section title="Funciones y su respaldo" className="mb-10">
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-card">
          {FEATURES.map((f) => (
            <li key={f.id} className="px-4 py-3">
              <p className="font-medium">{f.title}</p>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-ink-2">
                {f.evidence.map((e) => (
                  <a key={e} href={`#${e}`} className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent hover:underline" title={byId.get(e)?.principle}>
                    {e} · {byId.get(e)?.principle}
                  </a>
                ))}
                {f.experimental ? <Badge tone="warn">Sin evidencia directa: {f.experimental}</Badge> : null}
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Registro de evidencia">
        <div className="space-y-3">
          {EVIDENCE.map((e) => (
            <article key={e.id} id={e.id} className="scroll-mt-4 rounded-card border border-line bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="num text-sm font-semibold text-ink-3">{e.id}</span>
                <h3 className="text-lg font-semibold">{e.principle}</h3>
                <Badge tone={tone(e.confidence)}>Confianza {e.confidence}</Badge>
              </div>
              <p className="mt-1">{e.decision}</p>
              <ul className="mt-2 space-y-0.5 text-sm text-ink-2">
                {e.sources.map((s, i) => (
                  <li key={i}>
                    {s.doi ? (
                      <a className="text-accent underline" href={`https://doi.org/${s.doi}`} target="_blank" rel="noopener noreferrer">
                        {s.label}
                      </a>
                    ) : (
                      s.label
                    )}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </Section>
    </>
  );
}
