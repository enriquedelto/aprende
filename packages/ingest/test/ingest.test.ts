import { MockProvider, defaultMockHandlers } from "@aprende/ai";
import { conceptsNeedingContent, createSubjectFromTopic, generateConceptContent, type Ctx } from "@aprende/core";
import { citations, eq, items, sources, type Database } from "@aprende/db";
import { createTestDb } from "@aprende/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addSource, assertPublicUrl, chunkPages, embedItems, fetchUrl, findDuplicateItems, hashEmbedder, htmlToText, ingestSource, isPrivateAddress, listSources, makeLookup, searchSources, subjectExcerpts } from "../src";

let db: Database;
let close: () => Promise<void>;
let c: Ctx;
let subjectId: string;
const embedder = hashEmbedder();

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db as unknown as Database;
  close = t.close;
  c = { db, provider: new MockProvider(defaultMockHandlers()) };
  subjectId = await createSubjectFromTopic(c, { topic: "Fotosíntesis", depth: "simple", language: "es" });
});
afterAll(() => close());

describe("text extraction", () => {
  it("keeps the readable text of a page and drops scripts, navigation and markup", () => {
    const { title, text } = htmlToText(`<html><head><title>La c&eacute;lula</title><style>p{}</style></head><body><nav>Men&uacute;</nav><article><h1>Mitocondria</h1><p>Produce <b>ATP</b> &amp; calor.</p><script>alert(1)</script><p>Tiene dos membranas.</p></article><footer>pie</footer></body></html>`);
    expect(title).toBe("La célula");
    expect(text).toContain("Mitocondria");
    expect(text).toContain("Produce ATP & calor.");
    expect(text).not.toMatch(/alert|Menú|pie|<|p\{\}/);
    expect(text.split("\n\n").length).toBeGreaterThanOrEqual(3);
  });

  it("cuts passages at natural boundaries, with overlap and a locator", () => {
    const paragraph = (n: number) => `Párrafo ${n}. ` + "La planta convierte la luz en energía química. ".repeat(8);
    const chunks = chunkPages([{ text: [1, 2, 3, 4].map(paragraph).join("\n\n"), locator: "p. 7" }], 500, 80);
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((ch) => ch.text.length <= 600 && ch.locator === "p. 7")).toBe(true);
    expect(chunks.map((ch) => ch.position)).toEqual(chunks.map((_, i) => i));
    expect(chunkPages([{ text: "corto", locator: null }])).toEqual([]);
    const long = chunkPages([{ text: "x".repeat(3000), locator: null }], 500);
    expect(long.every((ch) => ch.text.length <= 700)).toBe(true);
  });
});

describe("fetching a URL", () => {
  it("refuses anything that points inside the home network", async () => {
    for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.20", "172.16.3.4", "169.254.169.254", "100.101.102.103", "::1", "fd7a:115c::1", "fe80::1"]) expect(isPrivateAddress(ip)).toBe(true);
    for (const ip of ["93.184.216.34", "8.8.8.8", "2606:4700::1111"]) expect(isPrivateAddress(ip)).toBe(false);
    for (const url of ["http://localhost:3000/x", "http://nuc/x", "http://192.168.1.10/", "http://nuc.tu-tailnet.ts.net/", "file:///etc/passwd", "ftp://example.com/x", "no es una url", "http://[::1]/"]) await expect(assertPublicUrl(url)).rejects.toThrow();
  });

  it("checks every redirect hop, so a public page cannot bounce inside", async () => {
    const fetcher = (async () => new Response(null, { status: 302, headers: { location: "http://192.168.1.1/admin" } })) as unknown as typeof fetch;
    await expect(fetchUrl("http://93.184.216.34/start", fetcher)).rejects.toThrow(/red interna/);
  });

  it("reads an HTML page and rejects one with no text", async () => {
    const page = `<html><title>Clorofila</title><body><article><p>${"La clorofila absorbe la luz roja y azul. ".repeat(10)}</p></article></body></html>`;
    const ok = (async () => new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } })) as unknown as typeof fetch;
    const r = await fetchUrl("http://93.184.216.34/clorofila", ok);
    expect(r.title).toBe("Clorofila");
    expect(r.pages[0]!.text).toContain("absorbe la luz");
    const empty = (async () => new Response("<html><body><script>app()</script></body></html>", { headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
    await expect(fetchUrl("http://93.184.216.34/vacia", empty)).rejects.toThrow(/apenas tiene texto/);
  });
});

describe("sources of a subject", () => {
  const notes = [
    "La fotosíntesis ocurre en los cloroplastos de las células vegetales. " + "Los cloroplastos contienen clorofila, el pigmento verde que capta la luz. ".repeat(6),
    "El ciclo de Calvin fija el dióxido de carbono en azúcares usando ATP y NADPH. " + "La enzima rubisco cataliza la fijación del carbono en el estroma. ".repeat(6),
    "Los estomas regulan el intercambio de gases y la pérdida de agua de la hoja. " + "Cuando hay sequía los estomas se cierran para conservar el agua. ".repeat(6),
  ].join("\n\n");

  it("validates what is added", async () => {
    await expect(addSource(db, { subjectId, kind: "url", title: "" })).rejects.toThrow();
    await expect(addSource(db, { subjectId, kind: "note", title: "Vacía", text: "  " })).rejects.toThrow(/vacío/);
    await expect(addSource(db, { subjectId, kind: "video", title: "Clase", text: "" })).rejects.toThrow(/transcripción/);
  });

  it("ingests a note into embedded passages and finds the relevant one", async () => {
    const id = await addSource(db, { subjectId, kind: "note", title: "Apuntes", text: notes });
    const r = await ingestSource(c, id, embedder);
    expect(r.chunks).toBeGreaterThanOrEqual(3);
    const [listed] = await listSources(db, subjectId);
    expect(listed).toMatchObject({ status: "ready", chunks: r.chunks, title: "Apuntes" });
    expect(listed).not.toHaveProperty("meta");
    const hits = await searchSources(db, embedder, subjectId, "rubisco y el ciclo de Calvin fijan carbono");
    expect(hits[0]!.text).toMatch(/Calvin/);
    expect(hits[0]!.distance).toBeLessThan(hits[hits.length - 1]!.distance);
    // Running it again replaces the passages instead of duplicating them.
    await ingestSource(c, id, embedder);
    expect((await listSources(db, subjectId))[0]!.chunks).toBe(r.chunks);
    expect((await subjectExcerpts(db, subjectId)).length).toBeGreaterThan(0);
  });

  it("records a clear error instead of failing silently", async () => {
    const id = await addSource(db, { subjectId, kind: "url", title: "Interna", uri: "http://192.168.1.1/" });
    const r = await ingestSource(c, id, embedder);
    expect(r.error).toMatch(/red interna/);
    const [row] = await db.select().from(sources).where(eq(sources.id, id));
    expect(row).toMatchObject({ status: "error", error: r.error });
    const bad = await addSource(db, { subjectId, kind: "pdf", title: "Truco", file: "../../etc/passwd" });
    expect((await ingestSource(c, bad, embedder)).error).toMatch(/no válido/);
  });

  it("grounds generated content on the passages and stores the citations", async () => {
    const [conceptId] = await conceptsNeedingContent(db, subjectId);
    const seen: string[] = [];
    const lookup = makeLookup(db, embedder);
    const report = await generateConceptContent(c, conceptId!, { lookup: async (s, q) => (seen.push(q), [...(await lookup(s, q)), ...(await searchSources(db, embedder, s, "cloroplastos clorofila", 1)).map((r) => ({ text: r.text, chunkId: r.chunkId, sourceId: r.sourceId }))]) });
    expect(seen.length).toBe(1);
    expect(report.items.stored).toBeGreaterThan(0);
    const cites = await db.select().from(citations);
    expect(cites.some((x) => x.targetType === "lesson_version")).toBe(true);
    expect(cites.filter((x) => x.targetType === "item").length).toBe(report.items.stored);
    expect(cites.every((x) => x.sourceId && x.quote.length > 0)).toBe(true);
  });

  it("finds items that are near copies of each other", async () => {
    expect(await embedItems(db, embedder, subjectId)).toBeGreaterThan(0);
    expect(await embedItems(db, embedder, subjectId)).toBe(0);
    const [any] = await db.select().from(items).where(eq(items.status, "verified")).limit(1);
    await db.insert(items).values({ subjectId, conceptId: any!.conceptId, objectiveId: any!.objectiveId, type: any!.type, payload: any!.payload as object, key: any!.key as object, status: "verified" });
    await embedItems(db, embedder, subjectId);
    const dups = await findDuplicateItems(db, subjectId, 0.001);
    expect(dups.some((d) => d.a === any!.id || d.b === any!.id)).toBe(true);
  });
});
