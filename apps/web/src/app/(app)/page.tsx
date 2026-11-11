import Link from "next/link";
import { BookOpen, Plus } from "lucide-react";
import { activity, dashboard, listSubjects, sessionPreview } from "@aprende/core";
import { StartSessionButton } from "@/components/action-buttons";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { StageBar } from "@/components/stage";
import { readCtx } from "@/lib/session";

export const metadata = { title: "Inicio" };

export default async function Home() {
  const c = await readCtx();
  const subjects = (await listSubjects(c.db)).filter((s) => s.status === "active");
  const [cards, days] = await Promise.all([Promise.all(subjects.map(async (s) => ({ subject: s, preview: await sessionPreview(c, s.id), dash: await dashboard(c, s.id) }))), activity(c, 28)]);
  const byDay = new Map(days.map((d) => [d.day, d.n]));
  const today = new Date();
  const calendar = Array.from({ length: 28 }, (_, i) => {
    const d = new Date(today.getTime() - (27 - i) * 86_400_000).toISOString().slice(0, 10);
    return { d, n: byDay.get(d) ?? 0 };
  });

  return (
    <>
      <PageHeader
        title="Hoy"
        subtitle={cards.length ? "Lo que toca según lo que recuerdas y lo que te falta por aprender." : undefined}
        actions={
          <Button asChild variant="outline">
            <Link href="/materias/nueva">
              <Plus /> Nueva materia
            </Link>
          </Button>
        }
      />
      {!cards.length ? (
        <Empty icon={<BookOpen />} title="Todavía no estás aprendiendo nada aquí">
          <p className="mb-3">Di qué quieres aprender y se preparará un mapa de conceptos, lecciones y preguntas.</p>
          <Button asChild>
            <Link href="/materias/nueva">Empezar una materia</Link>
          </Button>
        </Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {cards.map(({ subject, preview, dash }) => {
            const todo = preview.due + preview.checks + Math.min(preview.newAvailable, 8);
            return (
              <Card key={subject.id} className="flex flex-col gap-3">
                <div>
                  <Link href={`/materias/${subject.id}`} className="text-xl font-semibold hover:underline" style={{ fontFamily: "var(--font-display)" }}>
                    {subject.title}
                  </Link>
                  <p className="mt-0.5 text-sm text-ink-2">
                    <span className="num">{preview.due}</span> repasos · <span className="num">{preview.newAvailable}</span> nuevos disponibles
                    {preview.checks ? (
                      <>
                        {" "}
                        · <span className="num">{preview.checks}</span> por demostrar
                      </>
                    ) : null}
                  </p>
                </div>
                <StageBar stages={dash.stages} />
                <div className="mt-auto flex items-center gap-2">
                  <StartSessionButton subjectId={subject.id} variant={todo ? "primary" : "outline"} className="flex-1">
                    {todo ? "Estudiar" : "Nada pendiente: estudiar de todos modos"}
                  </StartSessionButton>
                  <Button asChild variant="ghost">
                    <Link href={`/materias/${subject.id}`}>Progreso</Link>
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {cards.length ? (
        <section className="mt-8">
          <h2 className="mb-2 text-lg font-semibold">Últimas cuatro semanas</h2>
          <div className="grid max-w-xs grid-cols-7 gap-1" role="img" aria-label={`Has estudiado ${calendar.filter((x) => x.n).length} de los últimos 28 días`}>
            {calendar.map((x) => (
              <div key={x.d} title={`${x.d}: ${x.n} respuestas`} className="aspect-square rounded" style={{ background: x.n ? "var(--accent)" : "var(--paper-2)", opacity: x.n ? Math.min(1, 0.35 + x.n / 40) : 1 }} />
            ))}
          </div>
          <p className="mt-2 max-w-md text-sm text-ink-2">Sin rachas que mantener: saltarse un día no rompe nada, los repasos se reordenan solos.</p>
        </section>
      ) : null}
    </>
  );
}
