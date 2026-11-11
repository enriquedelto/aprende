import { exportCards, getSubject } from "@aprende/core";
import { db } from "@/lib/db";
import { getApiUser } from "@/lib/session";

/** Practice cards of a subject as tab-separated text that Anki imports directly. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getApiUser(req))) return Response.json({ error: "No autenticado" }, { status: 401 });
  const { id } = await params;
  const subject = /^[0-9a-f-]{36}$/i.test(id) ? await getSubject(db(), id) : null;
  if (!subject) return Response.json({ error: "Materia desconocida" }, { status: 404 });
  const name = subject.title.normalize("NFD").replace(/[^\w ]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "tarjetas";
  return new Response(await exportCards(db(), id), { headers: { "content-type": "text/plain; charset=utf-8", "content-disposition": `attachment; filename="${name}.txt"`, "cache-control": "no-store" } });
}
