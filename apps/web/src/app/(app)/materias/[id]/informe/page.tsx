import Link from "next/link";
import { notFound } from "next/navigation";
import { effectivenessReport, getSubject, listExams, reservedLeft } from "@aprende/core";
import { ExamButton, RebuildButton } from "@/components/action-buttons";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { readCtx } from "@/lib/session";

export const metadata = { title: "¿Está funcionando?" };

const pct = (x: number | null | undefined) => (x == null ? "—" : `${Math.round(x * 100)} %`);
const signed = (x: number | null | undefined) => (x == null ? "—" : `${x > 0 ? "+" : ""}${Math.round(x * 100)} puntos`);

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await readCtx();
  const subject = await getSubject(c.db, id);
  if (!subject) notFound();
  const [r, exams, left] = await Promise.all([effectivenessReport(c, id), listExams(c.db, id), reservedLeft(c.db, id)]);
  const lastExam = r.exams[0]?.score ?? null;
  const cal = r.calibration;

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`/materias/${id}`} className="text-accent hover:underline">
          ← {subject.title}
        </Link>
      </p>
      <PageHeader title="¿Está funcionando?" subtitle={`Últimos ${r.days} días · ${r.attempts} respuestas corregidas. Comparaciones que puedes comprobar, no puntos que perseguir.`} />
      {r.caveat ? <p className="mb-4 rounded-xl bg-mark-soft p-3 text-sm">{r.caveat}</p> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold">Memoria: lo previsto frente a lo real</h2>
          <p className="mb-3 text-sm text-ink-2">En cada repaso el sistema predice la probabilidad de que lo recuerdes. Si acierta, los intervalos están bien puestos.</p>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <Big label="Previsto" value={pct(r.retention.predicted)} />
            <Big label="Real" value={pct(r.retention.actual)} />
            <Big label="Diferencia" value={signed(r.retention.gap)} />
          </dl>
          <p className="mt-3 text-sm text-ink-2">
            {r.retention.n < 20
              ? "Aún hay pocos repasos para sacar conclusiones."
              : Math.abs(r.retention.gap ?? 0) <= 0.05
                ? "La predicción encaja con lo que recuerdas."
                : (r.retention.gap ?? 0) < 0
                  ? "Recuerdas menos de lo previsto: conviene subir la retención objetivo en Ajustes o reoptimizar los parámetros."
                  : "Recuerdas más de lo previsto: podrías bajar la retención objetivo y repasar menos."}
          </p>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold">Calibración: lo que crees saber</h2>
          <p className="mb-3 text-sm text-ink-2">Tu seguridad antes de ver la solución frente a tus aciertos. Lo ideal es que coincidan.</p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-ink-2">
                <th className="py-1 font-medium">Decías estar…</th>
                <th className="py-1 text-right font-medium">Respuestas</th>
                <th className="py-1 text-right font-medium">Acertaste</th>
              </tr>
            </thead>
            <tbody>
              {cal.bins
                .filter((b) => b.n)
                .map((b) => (
                  <tr key={b.from} className="border-t border-line">
                    <td className="py-1">{pct(b.meanConfidence)} seguro</td>
                    <td className="num py-1 text-right">{b.n}</td>
                    <td className="num py-1 text-right font-semibold">{pct(b.accuracy)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm text-ink-2">
            Exceso de confianza medio: <strong>{signed(cal.overconfidence)}</strong>
            {r.calibrationTrend.firstHalf != null && r.calibrationTrend.secondHalf != null ? ` (antes ${signed(r.calibrationTrend.firstHalf)}, ahora ${signed(r.calibrationTrend.secondHalf)})` : ""}.
          </p>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold">Práctica frente a examen</h2>
          <p className="mb-3 text-sm text-ink-2">Los exámenes usan preguntas que nunca has visto y sin ayuda. Si la práctica va mucho mejor que el examen, la práctica engaña.</p>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <Big label="Acierto en práctica" value={pct(r.practiceAccuracy)} />
            <Big label="Último examen" value={pct(lastExam)} />
            <Big label="Con ayuda" value={pct(r.helpRate)} />
          </dl>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <ExamButton subjectId={id} variant="outline" size="sm">
              Hacer un examen
            </ExamButton>
            <span className="text-sm text-ink-2">
              Quedan <span className="num">{left}</span> preguntas reservadas sin usar.
            </span>
          </div>
          {exams.length ? (
            <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
              {exams.slice(0, 6).map((e) => (
                <li key={e.id} className="flex justify-between gap-3">
                  <Link className="text-accent hover:underline" href={`/materias/${id}/examen/${e.id}`}>
                    {e.title}
                  </Link>
                  <span className="num">{e.status === "done" ? pct(e.score) : "sin terminar"}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        <Card>
          <h2 className="text-lg font-semibold">Ritmo y calidad</h2>
          <dl className="mt-2 space-y-1 text-sm">
            <Row label="Días hasta demostrar un concepto (mediana)" value={r.medianDaysToMastery == null ? "—" : r.medianDaysToMastery.toFixed(1).replace(".", ",")} />
            <Row label="Preguntas marcadas como dudosas" value={String(r.flaggedItems)} />
          </dl>
          {r.flaggedItems ? (
            <p className="mt-2 text-sm">
              <Link href="/revision" className="text-accent underline">
                Revisar las preguntas dudosas
              </Link>
            </p>
          ) : null}
          <p className="mt-4 border-t border-line pt-3 text-sm text-ink-2">Todo el estado se calcula a partir del registro de respuestas. Si cambias ajustes del modelo puedes recalcularlo entero.</p>
          <RebuildButton subjectId={id} variant="ghost" size="sm" className="mt-1">
            Recalcular desde el registro
          </RebuildButton>
        </Card>
      </div>
      <p className="mt-6 max-w-prose text-sm text-ink-3">Con una sola persona los parámetros del modelo parten de valores por defecto y estas cifras son descriptivas. Esta aplicación no ha sido evaluada en ningún estudio.</p>
    </>
  );
}

const Big = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-xl bg-paper-2 px-2 py-3">
    <dd className="num text-xl font-semibold">{value}</dd>
    <dt className="text-xs text-ink-2">{label}</dt>
  </div>
);

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between gap-3">
    <dt className="text-ink-2">{label}</dt>
    <dd className="num font-semibold">{value}</dd>
  </div>
);
