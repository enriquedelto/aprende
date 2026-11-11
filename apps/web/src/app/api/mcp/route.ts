/**
 * MCP endpoint: lets an assistant such as Claude Code read the library and add material to it.
 * It is off unless MCP_TOKEN is set, and every request must carry that token.
 *
 * What it deliberately cannot do: record answers, change mastery or reveal reserved exam items.
 * Evidence of learning only comes from the learner answering in the app (D03).
 */
import { timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { addFlashcard, dashboard, effectivenessReport, getConcept, getLesson, JOBS, listSubjects, sessionPreview, weeklySummary } from "@aprende/core";
import { addSource } from "@aprende/ingest";
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs";

export const dynamic = "force-dynamic";

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });
const fail = (msg: string) => ({ content: [{ type: "text" as const, text: msg }], isError: true });
const guard = async (fn: () => Promise<ReturnType<typeof text>>) => {
  try {
    return await fn();
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
};

function authorized(req: Request): boolean {
  const expected = process.env.MCP_TOKEN;
  if (!expected || expected.length < 24) return false;
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function buildServer() {
  const server = new McpServer({ name: "aprende", version: "0.1.0" }, { instructions: "Aprende: biblioteca personal de aprendizaje. Puedes consultar materias, progreso y lecciones, y añadir tarjetas o fuentes. No puedes registrar respuestas ni dar nada por aprendido: eso solo ocurre cuando la persona responde en la aplicación." });
  const c = { db: db() };
  const id = z.string().uuid();

  server.registerTool("list_subjects", { description: "Materias con lo que hay pendiente hoy en cada una.", inputSchema: {}, annotations: { readOnlyHint: true } }, async () =>
    guard(async () => {
      const subjects = (await listSubjects(c.db)).filter((s) => s.status === "active");
      return text(await Promise.all(subjects.map(async (s) => ({ id: s.id, title: s.title, ...(await sessionPreview(c, s.id)) }))));
    }),
  );

  server.registerTool("get_progress", { description: "Conceptos de una materia con su etapa de dominio, puntos débiles y confusiones abiertas.", inputSchema: { subjectId: id }, annotations: { readOnlyHint: true } }, async ({ subjectId }) =>
    guard(async () => {
      const d = await dashboard(c, subjectId);
      return text({ stages: d.stages, due: d.due, concepts: d.concepts.map((x) => ({ id: x.id, title: x.title, stage: x.stage, skipped: x.skipped, estimate: x.pKnown, unlocked: x.unlocked })), weak: d.weak.map((w) => w.title), misconceptions: d.misconceptions.map((m) => ({ label: m.label, times: m.count })) });
    }),
  );

  server.registerTool("get_concept", { description: "Un concepto: resumen, objetivos y su lección. No incluye preguntas ni soluciones.", inputSchema: { conceptId: id }, annotations: { readOnlyHint: true } }, async ({ conceptId }) =>
    guard(async () => {
      const data = await getConcept(c.db, conceptId);
      if (!data) return fail("Concepto desconocido");
      const lesson = await getLesson(c.db, conceptId);
      return text({ title: data.concept.title, summary: data.concept.summary, objectives: data.objectives.map((o) => o.statement), lesson: lesson ? { title: lesson.title, blocks: lesson.blocks.filter((b) => b.type !== "retrieval") } : null, practiceItems: data.items.filter((i) => i.item.pool === "practice" && i.item.status === "verified").length });
    }),
  );

  server.registerTool("get_report", { description: "Informe de eficacia de una materia: retención prevista y real, calibración y exámenes.", inputSchema: { subjectId: id }, annotations: { readOnlyHint: true } }, async ({ subjectId }) => guard(async () => text(await effectivenessReport(c, subjectId))));

  server.registerTool("get_week", { description: "Resumen de la última semana de estudio.", inputSchema: {}, annotations: { readOnlyHint: true } }, async () => guard(async () => text(await weeklySummary(c))));

  server.registerTool("add_flashcard", { description: "Añade una tarjeta propia (pregunta y respuesta) a un concepto. Se programará como cualquier otro objetivo.", inputSchema: { conceptId: id, front: z.string().min(1).max(500), back: z.string().min(1).max(500) } }, async ({ conceptId, front, back }) =>
    guard(async () => text({ ok: true, itemId: await addFlashcard(c.db, conceptId, front, back) })),
  );

  server.registerTool(
    "add_source",
    { description: "Añade material a una materia: una página web (url) o un texto (text). Se procesa en segundo plano y servirá de base para generar contenido.", inputSchema: { subjectId: id, title: z.string().max(200).optional(), url: z.string().url().optional(), text: z.string().max(400_000).optional() } },
    async ({ subjectId, title, url, text: body }) =>
      guard(async () => {
        if (!url && !body) return fail("Indica url o text");
        const sourceId = await addSource(c.db, url ? { subjectId, kind: "url", title: title ?? url, uri: url } : { subjectId, kind: "note", title: title ?? "Nota", text: body });
        await enqueue(JOBS.ingestSource, { sourceId });
        return text({ ok: true, sourceId });
      }),
  );

  return server;
}

async function handle(req: Request) {
  if (!process.env.MCP_TOKEN) return Response.json({ error: "MCP desactivado" }, { status: 404 });
  if (!authorized(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const server = buildServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    void server.close().catch(() => undefined);
  }
}

export const POST = handle;
export const GET = async () => Response.json({ error: "Usa POST" }, { status: 405 });
export const DELETE = GET;
