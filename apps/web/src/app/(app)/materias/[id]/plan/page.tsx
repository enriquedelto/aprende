import Link from "next/link";
import { notFound } from "next/navigation";
import { getSubject, studyPlan } from "@aprende/core";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { readCtx } from "@/lib/session";
import { PlanForm } from "./form";

export const metadata = { title: "Plan" };

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await readCtx();
  const subject = await getSubject(c.db, id);
  if (!subject) notFound();
  const p = await studyPlan(c, id);
  const date = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "long" });
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`/materias/${id}`} className="text-accent hover:underline">
          ← {subject.title}
        </Link>
      </p>
      <PageHeader title="Plan de estudio" subtitle="Decide cuánto y cuándo; los repasos los coloca el sistema." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <PlanForm subjectId={id} plan={{ dailyMinutes: p.settings?.dailyMinutes ?? 20, maxNewPerDay: p.settings?.maxNewPerDay ?? 8, deadline: p.settings?.deadline ?? "", weekdays: p.settings?.weekdays ?? [], whenWhere: p.settings?.whenWhere ?? "" }} />
        </Card>
        <Card>
          <h2 className="mb-2 text-lg font-semibold">Lo que sale con este ritmo</h2>
          <dl className="space-y-1 text-sm">
            <Row label="Objetivos por introducir" value={`${p.remainingNew} de ${p.totalObjectives}`} />
            <Row label="Nuevos por día de estudio" value={String(p.plan.newPerDay)} />
            <Row label="Capacidad por día" value={String(p.plan.capacityPerDay)} />
            <Row label="Terminarías de introducir" value={p.plan.finishDate ? date(p.plan.finishDate) : "—"} />
          </dl>
          {p.remainingNew > 0 && !p.plan.feasible ? (
            <p className="mt-3 rounded-xl bg-danger-soft p-3 text-sm">
              No cabe: con este tiempo diario quedarían <strong>{p.plan.shortfall}</strong> objetivos sin introducir antes de la fecha. Puedes subir los minutos, añadir días o mover la fecha.
            </p>
          ) : null}
          <p className="mt-3 text-sm text-ink-2">La mitad del tiempo diario se reserva para repasar; los dos últimos días antes de la fecha no introducen material nuevo.</p>
        </Card>
      </div>
    </>
  );
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between gap-3">
    <dt className="text-ink-2">{label}</dt>
    <dd className="num font-semibold">{value}</dd>
  </div>
);
