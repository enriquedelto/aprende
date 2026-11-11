/**
 * `pnpm --filter @aprende/worker ingest:smoke <archivo.pdf | https://…> "<consulta>"`: ingest one
 * real source with the real embedding model on a throwaway in-memory database, then search it.
 * Prints pages, passages, timings and the closest passages to the query. Writes nothing real.
 */
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createEmptySubject } from "@aprende/core";
import { type Database } from "@aprende/db";
import { createTestDb } from "@aprende/db/testing";
import { addSource, ingestSource, localEmbedder, searchSources } from "@aprende/ingest";

const [input, query = "¿De qué trata?"] = process.argv.slice(2);
if (!input) {
  console.error('Uso: ingest:smoke <archivo.pdf | https://…> "<consulta>"');
  process.exit(2);
}

const uploads = await mkdtemp(join(tmpdir(), "aprende-ingest-"));
process.env.UPLOADS_DIR = uploads;
const { db: testDb, close } = await createTestDb();
const db = testDb as unknown as Database;
const embedder = localEmbedder();
let failed = false;
try {
  const subjectId = await createEmptySubject(db, "Prueba de ingesta");
  const isUrl = /^https?:\/\//i.test(input);
  if (!isUrl) await copyFile(input, join(uploads, "fuente.pdf"));
  const sourceId = await addSource(db, isUrl ? { subjectId, kind: "url", title: input, uri: input } : { subjectId, kind: "pdf", title: basename(input), file: "fuente.pdf" });

  const t0 = Date.now();
  const r = await ingestSource({ db }, sourceId, embedder);
  if ("error" in r && r.error) throw new Error(r.error);
  console.log(`✔ ingesta: ${r.chunks} pasajes en ${((Date.now() - t0) / 1000).toFixed(1)} s (incluye cargar el modelo la primera vez)`);

  const t1 = Date.now();
  const hits = await searchSources(db, embedder, subjectId, query, 3);
  console.log(`✔ búsqueda «${query}» en ${Date.now() - t1} ms:`);
  for (const h of hits) console.log(`  ${Number(h.distance).toFixed(3)} · ${h.locator ?? "-"} · «${h.text.slice(0, 160).replace(/\s+/g, " ")}…»`);
  if (!hits.length) throw new Error("La búsqueda no devolvió nada");
} catch (e) {
  failed = true;
  console.error(`✘ ${e instanceof Error ? e.message : String(e)}`);
} finally {
  await close();
  await rm(uploads, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
