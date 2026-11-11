import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getSubject, JOBS, UserError } from "@aprende/core";
import { addSource, uploadsDir } from "@aprende/ingest";
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs";
import { getApiUser } from "@/lib/session";

const MAX_PDF = 25 * 1024 * 1024;

/** Add a source to a subject: a PDF upload, a URL, or pasted text. Processing happens in the worker. */
export async function POST(req: Request) {
  if (!(await getApiUser(req))) return Response.json({ error: "No autenticado" }, { status: 401 });
  const fd = await req.formData().catch(() => null);
  if (!fd) return Response.json({ error: "Formulario inválido" }, { status: 400 });
  const subjectId = String(fd.get("subjectId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(subjectId) || !(await getSubject(db(), subjectId))) return Response.json({ error: "Materia desconocida" }, { status: 404 });
  const kind = String(fd.get("kind") ?? "");
  const title = String(fd.get("title") ?? "").trim().slice(0, 200);

  try {
    let sourceId: string;
    if (kind === "pdf") {
      const file = fd.get("file");
      if (!(file instanceof File) || !file.size) throw new UserError("Elige un archivo PDF");
      if (file.size > MAX_PDF) throw new UserError("El PDF supera los 25 MB");
      const bytes = new Uint8Array(await file.arrayBuffer());
      // Trust the content, not the name or the declared type.
      if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") throw new UserError("El archivo no es un PDF");
      const name = `${randomUUID()}.pdf`;
      await mkdir(uploadsDir(), { recursive: true });
      await writeFile(join(uploadsDir(), name), bytes, { mode: 0o600 });
      sourceId = await addSource(db(), { subjectId, kind: "pdf", title: title || file.name.replace(/\.pdf$/i, "").slice(0, 200), file: name });
    } else if (kind === "url") {
      const uri = String(fd.get("uri") ?? "").trim();
      if (!/^https?:\/\//i.test(uri)) throw new UserError("La dirección debe empezar por http:// o https://");
      sourceId = await addSource(db(), { subjectId, kind: "url", title: title || uri, uri });
    } else if (kind === "note" || kind === "video") {
      const text = String(fd.get("text") ?? "").slice(0, 400_000);
      sourceId = await addSource(db(), { subjectId, kind, title: title || (kind === "video" ? "Transcripción" : "Apuntes"), text, uri: kind === "video" ? String(fd.get("uri") ?? "").trim() || null : null });
    } else throw new UserError("Tipo de fuente no admitido");
    await enqueue(JOBS.ingestSource, { sourceId });
    return Response.json({ sourceId });
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
