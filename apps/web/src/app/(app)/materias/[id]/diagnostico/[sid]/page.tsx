import { notFound } from "next/navigation";
import { getSubject } from "@aprende/core";
import { readCtx } from "@/lib/session";
import { Placement } from "./placement";

export const metadata = { title: "Diagnóstico" };

export default async function PlacementPage({ params }: { params: Promise<{ id: string; sid: string }> }) {
  const { id, sid } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(sid)) notFound();
  const c = await readCtx();
  const subject = await getSubject(c.db, id);
  if (!subject) notFound();
  return <Placement subjectId={id} sessionId={sid} subjectTitle={subject.title} />;
}
