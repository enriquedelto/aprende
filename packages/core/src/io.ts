/**
 * Getting data in and out: a full JSON export, and cards as tab-separated text, which is the
 * format Anki imports and exports natively ("Notes in Plain Text").
 */
import { asc, attempts, conceptEdges, concepts, eq, events, gradingResults, inArray, items, lessons, lessonVersions, masteryStates, memoryStates, notes, objectives, settings, studyPlans, subjects, goals, type Database } from "@aprende/db";
import { addFlashcard } from "./content";
import { UserError } from "./context";
import { addConcept, createEmptySubject } from "./subjects";

/** Everything needed to rebuild the library elsewhere: content, the evidence log and settings. */
export async function exportAll(db: Database) {
  const [subjectRows, conceptRows, edgeRows, objectiveRows, lessonRows, versionRows, itemRows, attemptRows, gradeRows, eventRows, memoryRows, masteryRows, planRows, goalRows, noteRows, settingRows] = await Promise.all([
    db.select().from(subjects).orderBy(asc(subjects.createdAt)),
    db.select().from(concepts).orderBy(asc(concepts.position)),
    db.select().from(conceptEdges),
    db.select().from(objectives).orderBy(asc(objectives.position)),
    db.select().from(lessons),
    db.select().from(lessonVersions),
    db.select().from(items),
    db.select().from(attempts).orderBy(asc(attempts.at)),
    db.select().from(gradingResults),
    db.select().from(events).orderBy(asc(events.at)),
    db.select().from(memoryStates),
    db.select().from(masteryStates),
    db.select().from(studyPlans),
    db.select().from(goals),
    db.select().from(notes),
    db.select().from(settings),
  ]);
  return {
    format: "aprende-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    subjects: subjectRows,
    concepts: conceptRows,
    conceptEdges: edgeRows,
    objectives: objectiveRows,
    lessons: lessonRows,
    lessonVersions: versionRows,
    // Embeddings are derived and large: they are recomputed, not exported.
    items: itemRows.map(({ embedding: _e, ...rest }) => rest),
    attempts: attemptRows,
    gradingResults: gradeRows,
    events: eventRows,
    memoryStates: memoryRows,
    masteryStates: masteryRows,
    studyPlans: planRows,
    goals: goalRows,
    notes: noteRows,
    settings: settingRows,
  };
}

export interface CardRow {
  front: string;
  back: string;
  /** Deck or tag; becomes the concept the card goes under. */
  group: string;
}

export const stripHtml = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(div|p|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\[sound:[^\]]+\]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/**
 * Parse Anki's plain-text export: tab-separated, optional "#separator:" / "#html:" / "#tags column:"
 * / "#deck column:" headers, fields optionally wrapped in double quotes with "" as an escaped quote.
 */
export function parseCards(text: string): { cards: CardRow[]; skipped: number } {
  const lines = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n");
  let separator = "\t";
  let tagsColumn = -1;
  let deckColumn = -1;
  const body: string[] = [];
  for (const line of lines) {
    if (line.startsWith("#")) {
      const [key, value = ""] = line.slice(1).split(":");
      const v = value.trim().toLowerCase();
      if (key === "separator") separator = v === "tab" ? "\t" : v === "comma" ? "," : v === "semicolon" ? ";" : v === "pipe" ? "|" : v === "space" ? " " : value.trim() || "\t";
      if (key === "tags column") tagsColumn = Number(v) - 1;
      if (key === "deck column") deckColumn = Number(v) - 1;
      continue;
    }
    body.push(line);
  }
  // Split respecting quoted fields, which may contain the separator and line breaks.
  const records: string[][] = [];
  let field = "";
  let record: string[] = [];
  let quoted = false;
  const src = body.join("\n");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') (field += '"'), i++;
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === separator) (record.push(field), (field = ""));
    else if (ch === "\n") (record.push(field), records.push(record), (record = []), (field = ""));
    else field += ch;
  }
  if (field || record.length) (record.push(field), records.push(record));

  const cards: CardRow[] = [];
  let skipped = 0;
  for (const r of records) {
    if (r.every((x) => !x.trim())) continue;
    const used = new Set([tagsColumn, deckColumn]);
    const fields = r.map((x, i) => ({ x, i })).filter(({ i }) => !used.has(i)).map(({ x }) => stripHtml(x));
    const [front = "", back = ""] = fields;
    if (!front || !back) {
      skipped += 1;
      continue;
    }
    const deck = deckColumn >= 0 ? (r[deckColumn] ?? "").split("::").pop()!.trim() : "";
    const tag = tagsColumn >= 0 ? ((r[tagsColumn] ?? "").trim().split(/\s+/)[0] ?? "") : "";
    cards.push({ front: front.slice(0, 2000), back: back.slice(0, 2000), group: deck || tag || "Importadas" });
  }
  return { cards, skipped };
}

/**
 * Import cards into a subject (created if no id is given), one concept per deck or tag. Takes
 * Anki's plain-text export, or cards already read from an .apkg (`parseApkg`).
 */
export async function importCards(db: Database, input: { subjectId?: string | null; title?: string } & ({ text: string } | { parsed: { cards: CardRow[]; skipped: number } })) {
  const { cards, skipped } = "parsed" in input ? input.parsed : parseCards(input.text);
  if (!cards.length) throw new UserError("No se ha encontrado ninguna tarjeta. Exporta desde Anki como paquete (.apkg) o como «Notas en texto plano».");
  if (cards.length > 5000) throw new UserError("Demasiadas tarjetas de una vez (máximo 5000).");
  const subjectId = input.subjectId ?? (await createEmptySubject(db, input.title?.trim() || "Importado de Anki"));
  if (!input.subjectId) await db.update(subjects).set({ origin: "anki" }).where(eq(subjects.id, subjectId));
  const existing = await db.select().from(concepts).where(eq(concepts.subjectId, subjectId));
  const conceptOf = new Map(existing.map((c) => [c.title, c.id]));
  for (const card of cards) {
    if (!conceptOf.has(card.group)) {
      const id = await addConcept(db, subjectId, { title: card.group, objectives: [card.front] });
      // addConcept creates one placeholder objective; drop it, each card brings its own.
      await db.delete(objectives).where(eq(objectives.conceptId, id));
      conceptOf.set(card.group, id);
    }
    await addFlashcard(db, conceptOf.get(card.group)!, card.front, card.back);
  }
  return { subjectId, imported: cards.length, skipped, concepts: conceptOf.size };
}

const tsvField = (s: string) => (/[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** Short-answer and choice items of a subject as front/back/tag lines that Anki imports. */
export async function exportCards(db: Database, subjectId: string): Promise<string> {
  const cs = await db.select().from(concepts).where(eq(concepts.subjectId, subjectId));
  if (!cs.length) return "";
  const title = new Map(cs.map((c) => [c.id, c.title]));
  const rows = await db.select().from(items).where(inArray(items.conceptId, cs.map((c) => c.id)));
  const lines = ["#separator:tab", "#html:false", "#tags column:3"];
  for (const it of rows) {
    // The reserved bank stays out: exporting it would make those questions familiar.
    if (it.status !== "verified" || it.pool !== "practice") continue;
    const p = it.payload as { prompt?: string; options?: { id: string; text: string }[] };
    const k = it.key as { accepted?: string[]; correct?: string; value?: number; expression?: string };
    const back = it.type === "short" ? k.accepted?.[0] : it.type === "mcq" ? p.options?.find((o) => o.id === k.correct)?.text : it.type === "numeric" ? String(k.value) : it.type === "math" ? k.expression : undefined;
    if (!p.prompt || !back) continue;
    lines.push([p.prompt, it.explanation ? `${back}\n\n${it.explanation}` : back, (title.get(it.conceptId) ?? "").replace(/\s+/g, "_")].map(tsvField).join("\t"));
  }
  return lines.join("\n") + "\n";
}
