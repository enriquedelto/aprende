import Link from "next/link";
import { notFound } from "next/navigation";
import { getSubject } from "@aprende/core";
import { listSources } from "@aprende/ingest";
import { PageHeader, Section } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { readCtx } from "@/lib/session";
import { AddSource, DeleteSource } from "./client";

export const metadata = { title: "Fuentes" };

const KIND: Record<string, string> = { pdf: "PDF", url: "Web", video: "Vídeo", note: "Apuntes", text: "Texto", anki: "Anki" };

export default async function SourcesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await readCtx();
  const subject = await getSubject(c.db, id);
  if (!subject) notFound();
  const list = await listSources(c.db, id);
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`/materias/${id}`} className="text-accent hover:underline">
          ← {subject.title}
        </Link>
      </p>
      <PageHeader title="Fuentes" subtitle="Tu material. Las lecciones y preguntas que se generen después se apoyarán en él y guardarán de dónde sale cada cosa." />
      <AddSource subjectId={id} />
      <Section title="Añadidas" className="mt-8">
        {!list.length ? <Empty title="Sin fuentes">Sin ellas, el contenido se genera con lo que sabe el modelo y se verifica con una segunda pasada.</Empty> : null}
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-card">
          {list.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
              <Badge>{KIND[s.kind] ?? s.kind}</Badge>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{s.title}</span>
                <span className="block text-sm text-ink-2">
                  {s.status === "ready" ? `${s.chunks} pasajes · ${Math.round(s.textLength / 1000)} mil caracteres` : s.status === "pending" ? "Procesando… (recarga en un momento)" : (s.error ?? "No se pudo procesar")}
                </span>
              </span>
              <Badge tone={s.status === "ready" ? "ok" : s.status === "error" ? "danger" : "warn"}>{s.status === "ready" ? "Lista" : s.status === "error" ? "Error" : "En cola"}</Badge>
              <DeleteSource sourceId={s.id} subjectId={id} title={s.title} />
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
