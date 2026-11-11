import { MockProvider, defaultMockHandlers } from "@aprende/ai";
import { eq, items, reminders, type Database } from "@aprende/db";
import { createTestDb } from "@aprende/db/testing";
import { DatabaseSync } from "node:sqlite";
import { zstdCompressSync } from "node:zlib";
import { strToU8, zipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dueReminder, exportAll, exportCards, parseApkg, fsrsStatus, getGraph, getScheduler, importCards, localParts, parseCards, recordAttempt, resetFsrsParams, reviewHistories, saveFsrsParams, savePushSubscription, listPushSubscriptions, setReminder, setSetting, studyPlan, updateStudyPlan, weeklySummaryMessage, type Ctx } from "../src";

let db: Database;
let close: () => Promise<void>;
const at = (iso: string): Ctx => ({ db, provider: new MockProvider(defaultMockHandlers()), now: new Date(iso) });

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db as unknown as Database;
  close = t.close;
});
afterAll(() => close());

describe("cards as plain text", () => {
  it("parses Anki's export: headers, quotes, HTML, decks and tags", () => {
    const text = ['#separator:tab', "#html:true", "#deck column:1", "#tags column:4", 'Biología::Célula\t¿Qué produce la <b>mitocondria</b>?\tATP\tenergia', 'Biología::Célula\t"Pregunta con\ttabulador y ""comillas"""\t"Respuesta<br>en dos líneas"\t', "Historia\tSolo pregunta\t\t", ""].join("\n");
    const { cards, skipped } = parseCards(text);
    expect(skipped).toBe(1);
    expect(cards).toEqual([
      { front: "¿Qué produce la mitocondria?", back: "ATP", group: "Célula" },
      { front: 'Pregunta con\ttabulador y "comillas"', back: "Respuesta\nen dos líneas", group: "Célula" },
    ]);
    expect(parseCards("a;b\nc;d").cards.length).toBe(0);
    expect(parseCards("#separator:semicolon\na;b\nc;d").cards.map((c) => c.group)).toEqual(["Importadas", "Importadas"]);
    expect(parseCards("﻿uno\tdos\r\n").cards[0]).toMatchObject({ front: "uno", back: "dos" });
  });

  it("imports into a new subject, one concept per deck, and the cards are ready to study", async () => {
    const r = await importCards(db, { title: "Mi mazo", text: "#deck column:1\nCapitales\tFrancia\tParís\nCapitales\tItalia\tRoma\nRíos\tEl más largo de España\tTajo\n" });
    expect(r).toMatchObject({ imported: 3, skipped: 0, concepts: 2 });
    const g = await getGraph(db, r.subjectId);
    expect(g.concepts.map((c) => c.title)).toEqual(["Capitales", "Ríos"]);
    expect(g.objectives.length).toBe(3);
    const [card] = await db.select().from(items).where(eq(items.subjectId, r.subjectId)).limit(1);
    const out = await recordAttempt(at("2026-03-02T10:00:00Z"), { itemId: card!.id, response: { text: "paris" }, context: "practice" });
    expect(out.grade.status === "graded" && out.grade.correct).toBe(true);
    await expect(importCards(db, { text: "nada que importar" })).rejects.toThrow(/ninguna tarjeta/);
  });

  it("exports practice cards only, in a form that parses back", async () => {
    const r = await importCards(db, { title: "Ida y vuelta", text: 'x\tPregunta "rara"\tRespuesta\n'.replace("x\t", "") });
    await db.update(items).set({ pool: "reserved" }).where(eq(items.subjectId, r.subjectId));
    expect(parseCards(await exportCards(db, r.subjectId)).cards.length).toBe(0);
    await db.update(items).set({ pool: "practice" }).where(eq(items.subjectId, r.subjectId));
    const back = parseCards(await exportCards(db, r.subjectId));
    expect(back.cards).toEqual([{ front: 'Pregunta "rara"', back: "Respuesta\n\nRespuesta", group: "Importadas" }]);
  });

  it("the full export carries content and the evidence log, without embeddings", async () => {
    const dump = await exportAll(db);
    expect(dump.format).toBe("aprende-export");
    expect(dump.subjects.length).toBeGreaterThanOrEqual(2);
    expect(dump.attempts.length).toBe(1);
    expect(dump.items.every((i) => !("embedding" in i))).toBe(true);
    expect(JSON.stringify(dump).length).toBeGreaterThan(500);
  });
});

describe("Anki packages (.apkg)", () => {
  /** A minimal collection in the legacy (schema 11) or current (schema 18) layout. */
  function collection(layout: "legacy" | "current", notes: { flds: string[]; tags?: string; deck: number }[], decks: Record<number, string>): Uint8Array {
    const s = new DatabaseSync(":memory:");
    s.exec("CREATE TABLE notes (id integer PRIMARY KEY, guid text, mid integer, mod integer, usn integer, tags text, flds text, sfld integer, csum integer, flags integer, data text)");
    s.exec("CREATE TABLE cards (id integer PRIMARY KEY, nid integer, did integer, ord integer)");
    if (layout === "legacy") {
      s.exec("CREATE TABLE col (id integer PRIMARY KEY, decks text)");
      s.prepare("INSERT INTO col VALUES (1, ?)").run(JSON.stringify(Object.fromEntries(Object.entries(decks).map(([id, name]) => [id, { id: Number(id), name }]))));
    } else {
      s.exec("CREATE TABLE decks (id integer PRIMARY KEY, name text, mtime_secs integer, usn integer, common blob, kind blob)");
      // Current Anki stores the "::" of nested decks as U+001F.
      for (const [id, name] of Object.entries(decks)) s.prepare("INSERT INTO decks (id, name) VALUES (?, ?)").run(Number(id), name.replaceAll("::", "\u001f"));
    }
    notes.forEach((n, i) => {
      s.prepare("INSERT INTO notes (id, tags, flds) VALUES (?, ?, ?)").run(i + 1, n.tags ?? "", n.flds.join("\u001f"));
      s.prepare("INSERT INTO cards (id, nid, did, ord) VALUES (?, ?, ?, 0)").run(100 + i, i + 1, n.deck);
    });
    const bytes = s.serialize();
    s.close();
    // Real Anki collections are in WAL mode (header bytes 18-19 = 2), which deserialize refuses.
    bytes[18] = 2;
    bytes[19] = 2;
    return bytes;
  }

  const notes = [
    { flds: ["¿Qué produce la <b>mitocondria</b>?", "ATP<br><img src='a.png'>"], deck: 2 },
    { flds: ["La {{c1::mitocondria}} produce {{c2::ATP::molécula}}", "Respiración celular"], deck: 2 },
    { flds: ["<img src='solo-imagen.png'>", "Sin texto delante"], tags: " anatomia ", deck: 1 },
  ];
  const decks = { 1: "Default", 2: "Biología::Célula" };

  it("reads the legacy layout: fields, HTML, decks, cloze and image-only notes", () => {
    const apkg = zipSync({ "collection.anki2": collection("legacy", notes, decks), media: strToU8("{}") });
    const { cards, skipped, format } = parseApkg(apkg);
    expect(format).toBe("collection.anki2");
    expect(skipped).toBe(1);
    expect(cards).toEqual([
      { front: "¿Qué produce la mitocondria?", back: "ATP", group: "Célula" },
      { front: "La […] produce ATP", back: "La mitocondria produce ATP\n\nRespiración celular", group: "Célula" },
      { front: "La mitocondria produce [molécula]", back: "La mitocondria produce ATP\n\nRespiración celular", group: "Célula" },
    ]);
  });

  it("reads the current zstd layout and ignores the placeholder legacy collection", async () => {
    const placeholder = collection("legacy", [{ flds: ["Please update to the latest Anki version", ""], deck: 1 }], { 1: "Default" });
    const apkg = zipSync({ "collection.anki2": [placeholder, { level: 0 }], "collection.anki21b": [zstdCompressSync(collection("current", notes, decks)), { level: 0 }], meta: new Uint8Array([8, 3]) });
    const parsed = parseApkg(apkg);
    expect(parsed.format).toBe("collection.anki21b");
    expect(parsed.cards.map((c) => c.group)).toEqual(["Célula", "Célula", "Célula"]);
    const r = await importCards(db, { title: "Biología Anki", parsed });
    expect(r).toMatchObject({ imported: 3, skipped: 1, concepts: 1 });
    expect((await getGraph(db, r.subjectId)).concepts.map((c) => c.title)).toEqual(["Célula"]);
  });

  it("rejects what is not a package, with a message for the learner", () => {
    expect(() => parseApkg(strToU8("no soy un zip"))).toThrow(/no es un paquete/);
    expect(() => parseApkg(zipSync({ "otra.txt": strToU8("x") }))).toThrow(/ninguna colección/);
    expect(() => parseApkg(zipSync({ "collection.anki2": strToU8("no es sqlite") }))).toThrow(/dañada/);
  });
});

describe("reminders", () => {
  it("reads the wall clock in the configured timezone", () => {
    expect(localParts(new Date("2026-07-01T22:30:00Z"), "Europe/Madrid")).toEqual({ date: "2026-07-02", minutes: 30, weekday: 4 });
    expect(localParts(new Date("2026-01-15T07:05:00Z"), "Europe/Madrid")).toEqual({ date: "2026-01-15", minutes: 8 * 60 + 5, weekday: 4 });
  });

  it("fires once a day, after the chosen time, only when there is something to study", async () => {
    expect(await dueReminder(at("2026-03-03T19:00:00Z"))).toBeNull();
    await setReminder(db, { time: "19:00", weekdays: [], enabled: true });
    await expect(setReminder(db, { time: "25:00", weekdays: [], enabled: true })).rejects.toThrow();
    // 17:30 UTC is 18:30 in Madrid in March: too early.
    expect(await dueReminder(at("2026-03-03T17:30:00Z"))).toBeNull();
    const g = await db.select().from(items).limit(1);
    await updateStudyPlan(db, g[0]!.subjectId, { whenWhere: "después de cenar, en el escritorio" });
    const msg = await dueReminder(at("2026-03-03T18:05:00Z"));
    expect(msg).not.toBeNull();
    expect(msg!.title).toMatch(/repaso|material nuevo/);
    expect(msg!.url).toMatch(/^\/materias\//);
    expect(await dueReminder(at("2026-03-03T20:00:00Z"))).toBeNull();
    // Next day, but already studied: no nagging.
    const [card] = await db.select().from(items).limit(1);
    await recordAttempt(at("2026-03-04T09:00:00Z"), { itemId: card!.id, response: { text: "x" }, context: "practice" });
    expect(await dueReminder(at("2026-03-04T18:30:00Z"))).toBeNull();
    // Only on chosen weekdays (2026-03-05 is a Thursday = 4).
    await setReminder(db, { time: "19:00", weekdays: [1], enabled: true });
    expect(await dueReminder(at("2026-03-05T18:30:00Z"))).toBeNull();
    await db.update(reminders).set({ enabled: false });
    expect(await dueReminder(at("2026-03-09T18:30:00Z"))).toBeNull();
  });

  it("stores push subscriptions once per endpoint and builds the weekly message", async () => {
    await savePushSubscription(db, { endpoint: "https://push.example/1", keys: { p256dh: "a", auth: "b" } });
    await savePushSubscription(db, { endpoint: "https://push.example/1", keys: { p256dh: "c", auth: "d" } });
    const subs = await listPushSubscriptions(db);
    expect(subs.length).toBe(1);
    expect(subs[0]!.keys.p256dh).toBe("c");
    const w = await weeklySummaryMessage(at("2026-03-06T19:00:00Z"));
    expect(w!.body).toMatch(/día/);
    expect(await weeklySummaryMessage(at("2027-01-01T00:00:00Z"))).toBeNull();
  });
});

describe("FSRS parameters", () => {
  it("builds review histories and swaps trained parameters in and out", async () => {
    const histories = await reviewHistories(db);
    expect(histories.length).toBeGreaterThan(0);
    expect(histories[0]!.reviews[0]!.deltaDays).toBe(0);
    const status = await fsrsStatus(db);
    expect(status.active).toBeNull();
    expect(status.reviews).toBeLessThan(status.needed);
    await expect(saveFsrsParams(db, [1, 2, 3], 10)).rejects.toThrow(/inválidos/);
    const preset = (await getScheduler(db)).scheduler;
    const mem = preset.review(preset.newMemory("o", new Date("2026-01-01")), 3 as never, new Date("2026-01-01")).memory;
    const weights = [0.2, 3, 6, 16, 6.1686, 0.6457, 3.6807, 1.9795, 0, 1.3826, 0.7024, 0.5999, 0.8146, 0.6398, 1, 1.3207, 0.6707, 3.8668, 0.4416, 0.0934, 1.8631, 0.6162, 1.0869, 0.1567, 0.0801, 0.2421, 0.9464, 0.1433, 0.7145, 0, 0.5667, 0.3734, 0.5333, 0.3048];
    await saveFsrsParams(db, weights, 500);
    const { scheduler, paramsId } = await getScheduler(db);
    expect(paramsId).not.toBeNull();
    const trained = scheduler.review(scheduler.newMemory("o", new Date("2026-01-01")), 3 as never, new Date("2026-01-01")).memory;
    expect(trained.stability).not.toBeCloseTo(mem.stability, 3);
    await resetFsrsParams(db);
    expect((await getScheduler(db)).paramsId).toBeNull();
  });

  it("a stricter retention setting shortens intervals at once", async () => {
    const a = (await getScheduler(db)).scheduler;
    await setSetting(db, "fsrs.desiredRetention", 0.95);
    const b = (await getScheduler(db)).scheduler;
    const t = new Date("2026-01-01");
    expect(b.review(b.newMemory("o", t), 3 as never, t).memory.scheduledDays).toBeLessThan(a.review(a.newMemory("o", t), 3 as never, t).memory.scheduledDays);
    await expect(setSetting(db, "fsrs.desiredRetention", 0.5)).rejects.toThrow(/entre/);
    const g = await db.select().from(items).limit(1);
    expect((await studyPlan(at("2026-03-06T10:00:00Z"), g[0]!.subjectId)).plan.feasible).toBe(true);
  });
});
