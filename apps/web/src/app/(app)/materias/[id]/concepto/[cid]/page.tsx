import Link from "next/link";
import { notFound } from "next/navigation";
import { getConcept, getGraph, getLesson, masteryOf } from "@aprende/core";
import { GenerateButton, SkipButton } from "@/components/action-buttons";
import { PageHeader, Section } from "@/components/page-header";
import { STAGE_HELP, STAGE_LABEL, StageDot } from "@/components/stage";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { readCtx } from "@/lib/session";
import { ConceptLesson, FlashcardForm } from "./client";

export const metadata = { title: "Concepto" };

const STATUS: Record<string, { label: string; tone: "ok" | "warn" | "neutral" | "danger" }> = { verified: { label: "Verificada", tone: "ok" }, quarantine: { label: "En cuarentena", tone: "warn" }, draft: { label: "Borrador", tone: "neutral" }, retired: { label: "Retirada", tone: "danger" } };

export default async function ConceptPage({ params }: { params: Promise<{ id: string; cid: string }> }) {
  const { id, cid } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(cid)) notFound();
  const c = await readCtx();
  const data = await getConcept(c.db, cid);
  if (!data || data.concept.subjectId !== id) notFound();
  const [lesson, mastery, graph] = await Promise.all([getLesson(c.db, cid), masteryOf(c.db, cid), getGraph(c.db, id)]);
  const node = graph.concepts.find((x) => x.id === cid);
  const prereqs = graph.concepts.filter((x) => node?.prerequisites.includes(x.id));
  const practice = data.items.filter((i) => i.item.pool === "practice");
  const reserved = data.items.filter((i) => i.item.pool === "reserved" && i.item.status === "verified").length;

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`/materias/${id}`} className="text-accent hover:underline">
          ← Volver a la materia
        </Link>
      </p>
      <PageHeader
        title={data.concept.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2" title={STAGE_HELP[mastery.stage]}>
            <StageDot stage={mastery.stage} skipped={mastery.skipped} /> {mastery.skipped ? "Saltado (no cuenta como sabido)" : STAGE_LABEL[mastery.stage]}
            {mastery.attempts ? ` · estimación ${Math.round(mastery.pKnown * 100)} % tras ${mastery.attempts} respuestas` : ""}
          </span>
        }
        actions={<SkipButton subjectId={id} conceptId={cid} skipped={mastery.skipped} variant="ghost" size="sm" />}
      />
      {data.concept.summary ? <p className="mb-4 max-w-prose text-ink-2">{data.concept.summary}</p> : null}
      {prereqs.length ? (
        <p className="mb-6 text-sm text-ink-2">
          Necesita antes:{" "}
          {prereqs.map((p, i) => (
            <span key={p.id}>
              {i ? ", " : ""}
              <Link className="text-accent hover:underline" href={`/materias/${id}/concepto/${p.id}`}>
                {p.title}
              </Link>
            </span>
          ))}
        </p>
      ) : null}

      <Section title="Objetivos" className="mb-8">
        <ul className="list-disc space-y-1 pl-5">
          {data.objectives.map((o) => (
            <li key={o.id}>{o.statement}</li>
          ))}
        </ul>
      </Section>

      {lesson ? (
        <ConceptLesson conceptId={cid} title={lesson.title} blocks={lesson.blocks} />
      ) : (
        <Card className="max-w-xl">
          <h2 className="text-lg font-semibold">Sin lección todavía</h2>
          <p className="mb-3 mt-1 text-sm text-ink-2">El contenido se prepara por lotes de madrugada para no gastar el límite de la suscripción. También puedes pedirlo ahora.</p>
          <GenerateButton conceptId={cid} subjectId={id}>
            Generar lección y preguntas ahora
          </GenerateButton>
        </Card>
      )}

      <Section title="Preguntas" className="mt-10">
        <p className="text-sm text-ink-2">
          <span className="num">{practice.filter((i) => i.item.status === "verified").length}</span> para practicar · <span className="num">{reserved}</span> reservadas para exámenes (no se muestran aquí para que sigan midiendo de verdad).
        </p>
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-card">
          {practice.map(({ item, stats }) => (
            <li key={item.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
              <span className="min-w-0 flex-1 truncate">{String((item.payload as { prompt?: string }).prompt ?? "")}</span>
              <Badge>{item.type}</Badge>
              {item.transfer ? <Badge tone="accent">Transferencia</Badge> : null}
              {item.origin === "user" ? <Badge tone="mark">Tuya</Badge> : null}
              <Badge tone={STATUS[item.status]?.tone}>{STATUS[item.status]?.label}</Badge>
              {stats?.attempts ? (
                <span className="num text-ink-3">
                  {stats.correct}/{stats.attempts}
                </span>
              ) : null}
            </li>
          ))}
          {!practice.length ? <li className="px-4 py-3 text-sm text-ink-2">Aún no hay preguntas.</li> : null}
        </ul>
        <FlashcardForm conceptId={cid} subjectId={id} />
      </Section>
    </>
  );
}
