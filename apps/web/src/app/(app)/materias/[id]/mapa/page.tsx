import Link from "next/link";
import { notFound } from "next/navigation";
import { getGraph, getSubject } from "@aprende/core";
import { PageHeader } from "@/components/page-header";
import { readCtx } from "@/lib/session";
import { AddConcept, ConceptEditor } from "./editor";

export const metadata = { title: "Mapa de conceptos" };

export default async function MapPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await readCtx();
  const subject = await getSubject(c.db, id);
  if (!subject) notFound();
  const g = await getGraph(c.db, id);
  const all = g.concepts.map((x) => ({ id: x.id, title: x.title }));
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`/materias/${id}`} className="text-accent hover:underline">
          ← {subject.title}
        </Link>
      </p>
      <PageHeader title="Mapa de conceptos" subtitle="Lo que hay que saber y en qué orden. Un concepto no se abre hasta demostrar sus prerrequisitos." />
      <div className="space-y-3">
        {g.concepts.map((cn, i) => (
          <ConceptEditor key={cn.id} subjectId={id} index={i + 1} concept={{ id: cn.id, title: cn.title, summary: cn.summary, prerequisites: cn.prerequisites }} objectives={g.objectives.filter((o) => o.conceptId === cn.id).map((o) => o.statement)} all={all} />
        ))}
        <AddConcept subjectId={id} />
      </div>
    </>
  );
}
