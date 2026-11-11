/**
 * Read an Anki package (.apkg) into front/back cards. See the `anki-apkg` skill for the format.
 *
 * An .apkg is a zip holding a SQLite collection: `collection.anki21b` (zstd-compressed, current
 * Anki), `collection.anki21` or `collection.anki2` (legacy, plain SQLite). A current export may also
 * carry a placeholder `collection.anki2` that only says "update Anki", so the newest one wins.
 * Notes keep their fields in `notes.flds` separated by U+001F. Only text is imported: media files
 * are not read (images and audio are dropped from the fields), and review history is not imported
 * because Aprende measures from its own attempts.
 */
import { DatabaseSync } from "node:sqlite";
import { zstdDecompressSync } from "node:zlib";
import { unzipSync } from "fflate";
import { UserError } from "./context";
import { stripHtml, type CardRow } from "./io";

const COLLECTIONS = ["collection.anki21b", "collection.anki21", "collection.anki2"] as const;
/** A collection bigger than this is not a deck of text cards; refuse instead of filling memory. */
const MAX_COLLECTION = 400 * 1024 * 1024;
const MAX_CARDS = 5000;

const CLOZE = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;

/** One card per cloze number, as Anki does: that deletion hidden, the others shown. */
export function clozeCards(text: string, extra: string): { front: string; back: string }[] {
  const numbers = [...new Set([...text.matchAll(CLOZE)].map((m) => Number(m[1])))].sort((a, b) => a - b);
  return numbers.map((n) => ({
    front: text.replace(CLOZE, (_, num: string, answer: string, hint?: string) => (Number(num) === n ? `[${hint?.trim() || "…"}]` : answer)),
    back: [text.replace(CLOZE, (_, _num: string, answer: string) => answer), extra].filter((s) => s.trim()).join("\n\n"),
  }));
}

/** The last part of a deck name: "Idiomas::Alemán" → "Alemán". Current Anki stores "::" as U+001F. */
const deckLeaf = (name: string) => name.split(/\u001f|::/).pop()!.trim();

export function parseApkg(bytes: Uint8Array): { cards: CardRow[]; skipped: number; format: string } {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => (COLLECTIONS as readonly string[]).includes(f.name) && f.originalSize <= MAX_COLLECTION });
  } catch {
    throw new UserError("El archivo no es un paquete de Anki (.apkg) válido");
  }
  const name = COLLECTIONS.find((n) => files[n]);
  if (!name) throw new UserError("El paquete no contiene ninguna colección de Anki (o es demasiado grande)");
  let sqlite = files[name]!;
  if (name === "collection.anki21b") {
    try {
      sqlite = zstdDecompressSync(sqlite, { maxOutputLength: MAX_COLLECTION });
    } catch {
      throw new UserError("No se pudo descomprimir la colección de Anki");
    }
  }

  // Anki saves its collection in WAL mode (header bytes 18-19 = 2) and sqlite3_deserialize cannot
  // open a WAL database ("unable to open database file"). The bytes are the whole database, with no
  // -wal file beside them, so marking the copy as rollback-journal (1) is safe.
  if (sqlite.length > 19 && sqlite[18] === 2 && sqlite[19] === 2) {
    sqlite = new Uint8Array(sqlite);
    sqlite[18] = 1;
    sqlite[19] = 1;
  }

  const db = new DatabaseSync(":memory:");
  try {
    let tables: Set<string>;
    try {
      db.deserialize(sqlite);
      // A file that is not SQLite only fails on the first query.
      tables = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name));
    } catch {
      throw new UserError("La colección del paquete está dañada");
    }
    if (!tables.has("notes")) throw new UserError("La colección del paquete no tiene notas");

    // Deck of each note, through its first card. Current schema: table `decks`; legacy: JSON in `col.decks`.
    const deckNames = new Map<string, string>();
    if (tables.has("decks")) for (const d of db.prepare("SELECT id, name FROM decks").all() as { id: number | bigint; name: string }[]) deckNames.set(String(d.id), deckLeaf(d.name));
    else if (tables.has("col")) {
      const row = db.prepare("SELECT decks FROM col LIMIT 1").get() as { decks?: string } | undefined;
      try {
        for (const [id, d] of Object.entries(JSON.parse(row?.decks || "{}") as Record<string, { name?: string }>)) deckNames.set(id, deckLeaf(d.name ?? ""));
      } catch {
        /* no deck names: cards fall back to tags */
      }
    }
    const deckOf = new Map<string, string>();
    if (tables.has("cards")) for (const c of db.prepare("SELECT nid, did FROM cards ORDER BY nid, ord").all() as { nid: number | bigint; did: number | bigint }[]) if (!deckOf.has(String(c.nid))) deckOf.set(String(c.nid), deckNames.get(String(c.did)) ?? "");

    const cards: CardRow[] = [];
    let skipped = 0;
    for (const n of db.prepare("SELECT id, tags, flds FROM notes ORDER BY id").all() as { id: number | bigint; tags: string; flds: string }[]) {
      const fields = String(n.flds).split("\u001f").map(stripHtml);
      const deck = deckOf.get(String(n.id)) ?? "";
      const tag = String(n.tags).trim().split(/\s+/)[0] ?? "";
      const group = (deck && deck !== "Default" && deck !== "Predeterminado" ? deck : "") || tag || deck || "Importadas";
      const raw = String(n.flds).split("\u001f")[0] ?? "";
      const made = /\{\{c\d+::/.test(raw) ? clozeCards(fields[0]!, fields.slice(1).join("\n\n")) : [{ front: fields[0] ?? "", back: fields[1] ?? "" }];
      for (const m of made) {
        if (!m.front.trim() || !m.back.trim()) {
          skipped += 1;
          continue;
        }
        cards.push({ front: m.front.slice(0, 2000), back: m.back.slice(0, 2000), group });
      }
      if (cards.length > MAX_CARDS) throw new UserError(`Demasiadas tarjetas de una vez (máximo ${MAX_CARDS})`);
    }
    return { cards, skipped, format: name };
  } finally {
    db.close();
  }
}
