/**
 * Keeps the evidence register honest. Parses docs/evidencia.md into packages/core/src/evidence-rows.ts
 * (what the app shows), then fails if a feature of the catalogue points at a row that does not
 * exist, or has no evidence and is not declared experimental.
 *
 * Run with `pnpm check:evidence`. Pass --write to regenerate the rows file.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const md = readFileSync(join(root, "docs/evidencia.md"), "utf8");

interface Row {
  id: string;
  principle: string;
  decision: string;
  sources: { label: string; doi: string | null }[];
  confidence: string;
  where: string;
}

const rows: Row[] = [];
for (const line of md.split("\n")) {
  const cells = line.split("|").map((c) => c.trim());
  if (cells.length < 8 || !/^E\d{2}$/.test(cells[1]!)) continue;
  const sources = cells[4]!.split(";").map((s) => {
    const m = s.match(/^(.*?)\s*\[(10\.[^\]]+)\]/);
    return m ? { label: m[1]!.trim(), doi: m[2]! } : { label: s.trim(), doi: null };
  });
  rows.push({ id: cells[1]!, principle: cells[2]!, decision: cells[3]!, sources, confidence: cells[5]!, where: cells[6]! });
}
if (rows.length < 20) throw new Error(`Solo se han leído ${rows.length} filas de docs/evidencia.md: ¿ha cambiado el formato de la tabla?`);

const target = join(root, "packages/core/src/evidence-rows.ts");
const generated = `/** Generated from docs/evidencia.md by scripts/check-evidence.ts. Do not edit by hand. */
export interface EvidenceRow {
  id: string;
  principle: string;
  decision: string;
  sources: { label: string; doi: string | null }[];
  confidence: string;
  where: string;
}

export const EVIDENCE: EvidenceRow[] = ${JSON.stringify(rows, null, 2)};
`;

if (process.argv.includes("--write")) {
  writeFileSync(target, generated);
  console.log(`evidence-rows.ts regenerado (${rows.length} filas)`);
}

let current = "";
try {
  current = readFileSync(target, "utf8");
} catch {
  /* reported below */
}
const problems: string[] = [];
if (current.replace(/\r/g, "") !== generated) problems.push("packages/core/src/evidence-rows.ts no coincide con docs/evidencia.md: ejecuta `pnpm check:evidence --write`");

const { FEATURES } = await import("../packages/core/src/evidence.ts");
const ids = new Set(rows.map((r) => r.id));
for (const f of FEATURES) {
  if (!f.evidence.length && !f.experimental) problems.push(`${f.id} «${f.title}» no enlaza evidencia ni está marcada como experimental`);
  for (const e of f.evidence) if (!ids.has(e)) problems.push(`${f.id} apunta a ${e}, que no existe en docs/evidencia.md`);
}
const used = new Set(FEATURES.flatMap((f: { evidence: string[] }) => f.evidence));
const unused = rows.filter((r) => !used.has(r.id) && !/en contra|débil/.test(r.confidence)).map((r) => r.id);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Evidencia: ${rows.length} filas, ${FEATURES.length} funciones enlazadas.${unused.length ? ` Filas que ninguna función cita directamente: ${unused.join(", ")}.` : ""}`);
