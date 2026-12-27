import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import { conceptsNeedingContent, dashboard, listSubjects, resumableSession, sessionPreview, studyPlan } from "@aprende/core";
import { ExamButton, PlacementButton, QueueGenerationButton, StartSessionButton } from "@/components/action-buttons";
import { PageHeader, Section } from "@/components/page-header";
import { STAGE_HELP, STAGE_LABEL, StageBar, StageDot, StageLegend } from "@/components/stage";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { readCtx } from "@/lib/session";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const c = await readCtx();
  const { id } = await params;
  const s = (await listSubjects(c.db)).find((x) => x.id === id);
  return { title: s?.title ?? "Materia" };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function SubjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const c = await readCtx();
  const subject = (await listSubjects(c.db)).find((s) => s.id === id);
  if (!subject) notFound();
  const [d, preview, plan, missing, open] = await Promise.all([dashboard(c, id), sessionPreview(c, id), studyPlan(c, id), conceptsNeedingContent(c.db, id), resumableSession(c, id)]);
  const missingSet = new Set(missing);
  const maxLoad = Math.max(1, ...d.forecast.map((f) => f.count));
  const untouched = d.concepts.every((x) => x.attempts === 0);

  return (
    <>
      <PageHeader
        title={subject.title}
        subtitle={subject.description || undefined}
        actions={
          <>
            <StartSessionButton subjectId={id} size="lg">
              {open ? `Continuar (${open.remaining === 1 ? "queda 1" : `quedan ${open.remaining}`})` : "Estudiar"}
            </StartSessionButton>
            {preview.due + preview.checks + preview.newAvailable ? (
              <StartSessionButton subjectId={id} minutes={5} variant="outline">
                Solo 5 minutos
              </StartSessionButton>
            ) : null}
            <ExamButton subjectId={id} variant="outline">
              Examen
            </ExamButton>
          </>
        }
      />

      <nav aria-label="Secciones de la materia" className="mb-6 flex flex-wrap gap-2 text-sm">
        {[
          ["mapa", "Editar mapa"],
          ["plan", "Plan"],
          ["informe", "¿Está funcionando?"],
          ["fuentes", "Fuentes"],
        ].map(([href, label]) => (
          <Button key={href} asChild variant="soft" size="sm">
            <Link href={`/materias/${id}/${href}`}>{label}</Link>
          </Button>
        ))}
        <Button asChild variant="ghost" size="sm">
          <a href={`/api/export/cards/${id}`} download>
            Exportar tarjetas para Anki
          </a>
        </Button>
      </nav>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="mb-3 text-lg font-semibold">Dominio</h2>
          <StageBar stages={d.stages} />
          <div className="mt-3">
            <StageLegend />
          </div>
          {untouched && d.concepts.length ? (
            <div className="mt-4 rounded-xl bg-mark-soft p-3 text-sm">
              <p className="font-medium">¿Ya sabes parte de esto?</p>
              <p className="text-ink-2">Un diagnóstico corto evita que empieces por lo que ya dominas.</p>
              <PlacementButton subjectId={id} variant="outline" size="sm" className="mt-2">
                Hacer el diagnóstico
              </PlacementButton>
            </div>
          ) : null}
        </Card>
        <Card>
          <h2 className="mb-2 text-lg font-semibold">Hoy</h2>
          <dl className="space-y-1 text-sm">
            <Row label="Repasos pendientes" value={preview.due} />
            <Row label="Por demostrar sin ayuda" value={preview.checks} />
            <Row label="Objetivos nuevos disponibles" value={preview.newAvailable} />
            <Row label="Objetivos en repaso" value={d.scheduled} />
          </dl>
          {plan.goal ? (
            <p className="mt-3 border-t border-line pt-3 text-sm text-ink-2">
              Meta: {plan.goal.statement}
              {plan.goal.deadline ? ` · ${new Date(plan.goal.deadline).toLocaleDateString("es-ES", { day: "numeric", month: "long" })}` : ""}
              {plan.plan.feasible ? "" : ` · al ritmo actual faltarían ${plan.plan.shortfall} objetivos`}
            </p>
          ) : null}
        </Card>
      </div>

      <Section title="Conceptos" className="mt-8" action={missing.length ? <QueueGenerationButton subjectId={id} variant="ghost" size="sm">Preparar contenido ({missing.length} sin él)</QueueGenerationButton> : undefined}>
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-card">
          {d.concepts.map((cn) => (
            <li key={cn.id}>
              <Link href={`/materias/${id}/concepto/${cn.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper-2">
                <StageDot stage={cn.stage} skipped={cn.skipped} />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{cn.title}</span>
                  <span className="block text-sm text-ink-2" title={STAGE_HELP[cn.stage]}>
                    {cn.skipped ? "Saltado (no cuenta como sabido)" : STAGE_LABEL[cn.stage]}
                    {cn.pKnown != null && cn.attempts ? ` · estimación ${Math.round(cn.pKnown * 100)} %` : ""}
                    {missingSet.has(cn.id) ? " · sin contenido todavía" : ""}
                  </span>
                </span>
                {!cn.unlocked ? (
                  <span className="flex items-center gap-1 text-xs text-ink-3">
                    <Lock className="size-3.5" /> Faltan prerrequisitos
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
        {!d.concepts.length ? (
          <p className="text-ink-2">
            Esta materia no tiene conceptos. <Link href={`/materias/${id}/mapa`} className="text-accent underline">Añádelos en el mapa</Link>.
          </p>
        ) : null}
      </Section>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-1 text-lg font-semibold">Repasos previstos</h2>
          <p className="mb-3 text-sm text-ink-2">Próximos 14 días, según lo que la memoria aguanta.</p>
          <div className="flex h-28 items-end gap-1" role="img" aria-label={`Repasos previstos por día: ${d.forecast.map((f) => f.count).join(", ")}`}>
            {d.forecast.map((f, i) => (
              <div key={f.date} className="flex flex-1 flex-col items-center gap-1" title={`${f.date}: ${f.count}`}>
                <span className="num text-[10px] text-ink-3">{f.count || ""}</span>
                <div className="w-full rounded-t" style={{ height: `${(f.count / maxLoad) * 80}px`, minHeight: f.count ? 3 : 0, background: i === 0 ? "var(--mark)" : "var(--accent)" }} />
              </div>
            ))}
          </div>
          <p className="mt-1 flex justify-between text-xs text-ink-3">
            <span>Hoy</span>
            <span>+13 días</span>
          </p>
        </Card>
        <Card>
          <h2 className="mb-2 text-lg font-semibold">A qué prestar atención</h2>
          {!d.weak.length && !d.misconceptions.length ? <p className="text-sm text-ink-2">Nada destacable por ahora.</p> : null}
          {d.weak.length ? (
            <>
              <p className="text-sm font-medium text-ink-2">Conceptos que se resisten</p>
              <ul className="mb-3 mt-1 space-y-1 text-sm">
                {d.weak.map((w) => (
                  <li key={w.id}>
                    <Link className="text-accent hover:underline" href={`/materias/${id}/concepto/${w.id}`}>
                      {w.title}
                    </Link>{" "}
                    <span className="num text-ink-3">({Math.round((w.pKnown ?? 0) * 100)} %)</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {d.misconceptions.length ? (
            <>
              <p className="text-sm font-medium text-ink-2">Confusiones abiertas</p>
              <ul className="mt-1 space-y-1 text-sm">
                {d.misconceptions.slice(0, 6).map((m) => (
                  <li key={m.id}>
                    {m.label} <span className="num text-ink-3">×{m.count}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </Card>
      </div>
    </>
  );
}

const Row = ({ label, value }: { label: string; value: number }) => (
  <div className="flex justify-between gap-3">
    <dt className="text-ink-2">{label}</dt>
    <dd className="num font-semibold">{value}</dd>
  </div>
);
