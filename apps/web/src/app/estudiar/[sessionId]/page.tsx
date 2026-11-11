import { notFound } from "next/navigation";
import { eq, sessions } from "@aprende/db";
import { getGraph, REASON_TEXT, sessionQueue } from "@aprende/core";
import { Player, type Step } from "@/components/player";
import { readCtx } from "@/lib/session";

export const metadata = { title: "Estudiar" };

export default async function StudyPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) notFound();
  const c = await readCtx();
  const [s] = await c.db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  if (!s?.subjectId || s.kind !== "daily") notFound();
  const [queue, graph] = await Promise.all([sessionQueue(c, sessionId), getGraph(c.db, s.subjectId)]);
  return <Player sessionId={sessionId} subjectId={s.subjectId} mode="session" initialQueue={queue as unknown as Step[]} reasons={REASON_TEXT} concepts={Object.fromEntries(graph.concepts.map((x) => [x.id, x.title]))} />;
}
