import Link from "next/link";
import { notFound } from "next/navigation";
import { getExam, getGraph, REASON_TEXT, sessionQueue } from "@aprende/core";
import { PageHeader } from "@/components/page-header";
import { Player, type Step } from "@/components/player";
import { Card } from "@/components/ui/card";
import { readCtx } from "@/lib/session";

export const metadata = { title: "Examen" };

const pct = (x: number | null | undefined) => (x == null ? "—" : `${Math.round(x * 100)} %`);

interface Report {
  questions: number;
  answered: number;
  pendingGrades: number;
  score: number | null;
  perConcept: { conceptId: string; title: string; questions: number; score: number }[];
  transfer: { questions: number; score: number } | null;
  predictedRetention: number | null;
  calibration: { overconfidence: number | null };
}

export default async function ExamPage({ params }: { params: Promise<{ id: string; eid: string }> }) {
  const { id, eid } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(eid)) notFound();
  const c = await readCtx();
  const exam = await getExam(c.db, eid);
  if (!exam || exam.subjectId !== id || !exam.sessionId) notFound();

  if (exam.status === "open") {
    const [queue, graph] = await Promise.all([sessionQueue(c, exam.sessionId), getGraph(c.db, id)]);
    return <Player sessionId={exam.sessionId} subjectId={id} mode="exam" examId={eid} initialQueue={queue as unknown as Step[]} reasons={REASON_TEXT} concepts={Object.fromEntries(graph.concepts.map((x) => [x.id, x.title]))} />;
  }

  const r = exam.report as unknown as Report;
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`/materias/${id}/informe`} className="text-accent hover:underline">
          ← Informe
        </Link>
      </p>
      <PageHeader title={exam.title} subtitle={`${r.answered} de ${r.questions} preguntas respondidas, todas nuevas para ti y sin ayuda.`} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="text-center">
          <p className="num text-5xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
            {pct(r.score)}
          </p>
          <p className="text-sm text-ink-2">Nota</p>
          {r.pendingGrades ? <p className="mt-2 text-sm text-ink-2">{r.pendingGrades} respuesta(s) abiertas sin corregir todavía: no entran en la nota.</p> : null}
        </Card>
        <Card className="lg:col-span-2">
          <dl className="space-y-1 text-sm">
            <Row label="Lo que el modelo esperaba que recordaras" value={pct(r.predictedRetention)} />
            <Row label="Preguntas de transferencia" value={r.transfer ? `${pct(r.transfer.score)} (${r.transfer.questions})` : "ninguna"} />
            <Row label="Exceso de confianza" value={r.calibration.overconfidence == null ? "—" : `${Math.round(r.calibration.overconfidence * 100)} puntos`} />
          </dl>
          <p className="mt-3 text-sm text-ink-2">Estas preguntas ya no son nuevas, así que no volverán a usarse en otro examen.</p>
        </Card>
      </div>
      <h2 className="mb-2 mt-8 text-xl font-semibold">Por concepto, de peor a mejor</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-card">
        {r.perConcept.map((p) => (
          <li key={p.conceptId} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <Link className="hover:underline" href={`/materias/${id}/concepto/${p.conceptId}`}>
              {p.title}
            </Link>
            <span className="num text-sm">
              <strong>{pct(p.score)}</strong> <span className="text-ink-3">· {p.questions} pregunta{p.questions === 1 ? "" : "s"}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between gap-3">
    <dt className="text-ink-2">{label}</dt>
    <dd className="num font-semibold">{value}</dd>
  </div>
);
