import { importCards, parseApkg, UserError } from "@aprende/core";
import { db } from "@/lib/db";
import { getApiUser } from "@/lib/session";

/** Must stay below `proxyClientMaxBodySize` in next.config.ts, or the body arrives cut. */
const MAX_FILE = 100 * 1024 * 1024;
const MAX_TEXT = 5_000_000;

/**
 * Import cards from Anki: an .apkg package or the plain-text export, as a file or pasted text.
 * A route handler and not a server action, because actions cap the body at 1 MB.
 */
export async function POST(req: Request) {
  if (!(await getApiUser(req))) return Response.json({ error: "No autenticado" }, { status: 401 });
  const fd = await req.formData().catch(() => null);
  if (!fd) return Response.json({ error: "Formulario inválido" }, { status: 400 });
  const title = String(fd.get("title") ?? "").slice(0, 200);
  const file = fd.get("file");
  try {
    let result;
    if (file instanceof File && file.size) {
      if (file.size > MAX_FILE) throw new UserError("El archivo supera los 100 MB. En Anki, exporta sin «Incluir multimedia».");
      const bytes = new Uint8Array(await file.arrayBuffer());
      // Trust the content, not the name: a zip starts with "PK\x03\x04".
      const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
      if (isZip) result = await importCards(db(), { title: title || file.name.replace(/\.(apkg|colpkg)$/i, ""), parsed: parseApkg(bytes) });
      else {
        if (file.size > MAX_TEXT) throw new UserError("El archivo de texto es demasiado grande");
        result = await importCards(db(), { title, text: new TextDecoder().decode(bytes) });
      }
    } else {
      const text = String(fd.get("text") ?? "");
      if (text.length > MAX_TEXT) throw new UserError("El texto es demasiado largo");
      result = await importCards(db(), { title, text });
    }
    return Response.json(result);
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
