import { pendingGrades, recentGrades } from "@aprende/core";
import { GradeNowButton } from "@/components/action-buttons";
import { Markdown } from "@/components/markdown";
import { PageHeader, Section } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { readCtx } from "@/lib/session";

export const metadata = { title: "Correcciones" };

export default async function PendingPage() {
  const c = await readCtx();
  const [pending, recent] = await Promise.all([pendingGrades(c.db), recentGrades(c.db)]);
  return (
    <>
      <PageHeader
        title="Correcciones"
        subtitle="Las respuestas abiertas se corrigen con una rúbrica fija. Si la IA no está disponible esperan aquí; la sesión nunca se detiene por ello."
        actions={pending.length ? <GradeNowButton>Corregir ahora ({pending.length})</GradeNowButton> : undefined}
      />
      {pending.length ? (
        <Section title="En espera" className="mb-8">
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-card">
            {pending.map(({ attempt, item }) => (
              <li key={attempt.id} className="px-4 py-3">
                <p className="text-sm text-ink-2">{String((item.payload as { prompt?: string }).prompt ?? "")}</p>
                <p className="mt-1">{String((attempt.response as { text?: string }).text ?? "")}</p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <Section title="Corregidas hace poco">
        {!recent.length ? <Empty title="Aún no hay respuestas abiertas corregidas" /> : null}
        {recent.map(({ grade, attempt, item }) => {
          const rubric = ((item.key as { rubric?: { id: string; criterion: string }[] }).rubric ?? []) as { id: string; criterion: string }[];
          return (
            <article key={grade.id} className="space-y-2 rounded-card border border-line bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={grade.correct ? "ok" : "danger"}>{grade.correct ? "Superada" : "No superada"}</Badge>
                <span className="num text-sm text-ink-2">{Math.round(grade.score * 100)} %</span>
              </div>
              <p className="text-sm text-ink-2">{String((item.payload as { prompt?: string }).prompt ?? "")}</p>
              <blockquote className="border-l-4 border-line pl-3">{String((attempt.response as { text?: string }).text ?? "")}</blockquote>
              {grade.feedback ? <Markdown className="text-sm" text={grade.feedback} /> : null}
              <ul className="space-y-1 text-sm">
                {grade.criteria.map((cr) => (
                  <li key={cr.id} className="flex gap-2">
                    <span aria-hidden className={cr.met === 1 ? "text-ok" : cr.met ? "text-warn" : "text-danger"}>
                      {cr.met === 1 ? "✓" : cr.met ? "◐" : "✗"}
                    </span>
                    <span>
                      {Array.isArray(rubric) ? (rubric.find((r) => r.id === cr.id)?.criterion ?? cr.id) : cr.id}
                      <span className="sr-only">: {cr.met === 1 ? "cumplido" : cr.met ? "a medias" : "no cumplido"}</span>
                      {cr.note ? <span className="text-ink-2"> — {cr.note}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </Section>
    </>
  );
}
