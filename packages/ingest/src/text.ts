/** Getting plain text out of a source, and cutting it into passages. Pure, no database. */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class IngestError extends Error {}

const MAX_BYTES = 15 * 1024 * 1024;

export interface Page {
  text: string;
  /** "p. 3", a heading or a timestamp: where to point when citing. */
  locator: string | null;
}

export async function pdfPages(buffer: Uint8Array): Promise<Page[]> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(buffer);
  const { text } = await extractText(pdf, { mergePages: false });
  const pages = (text as string[]).map((t, i) => ({ text: t.replace(/[ \t]+\n/g, "\n").trim(), locator: `p. ${i + 1}` })).filter((p) => p.text.length > 0);
  // A scanned PDF has pages but no text layer: say so instead of storing nothing.
  if (pages.reduce((n, p) => n + p.text.length, 0) < 200) throw new IngestError("El PDF no tiene texto extraíble (¿está escaneado?).");
  return pages;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü", iquest: "¿", iexcl: "¡" };

/** Readable text of an HTML page: drops scripts, navigation and markup; keeps headings and paragraphs as lines. */
export function htmlToText(html: string): { title: string; text: string } {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? "";
  const body = html.match(/<(article|main)[^>]*>([\s\S]*?)<\/\1>/i)?.[2] ?? html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? html;
  const text = body
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|section|article|li|h[1-6]|tr|blockquote|pre)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title: decode(title), text };
}
const decode = (s: string) => s.replace(/&([a-z]+);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m);

/** The server lives on the home network: a URL given as a source must never reach inside it. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  return v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80") || v6.startsWith("::ffff:");
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new IngestError("La dirección no es válida.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new IngestError("Solo se admiten direcciones http o https.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (/(^localhost$|\.local$|\.internal$|\.ts\.net$|\.lan$)/i.test(host) || !host.includes(".") && isIP(host) === 0) throw new IngestError("Esa dirección apunta a la red interna.");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addresses.length) throw new IngestError("No se ha podido resolver esa dirección.");
  if (addresses.some((a) => isPrivateAddress(a.address))) throw new IngestError("Esa dirección apunta a la red interna.");
  return url;
}

export async function fetchUrl(raw: string, fetcher: typeof fetch = fetch): Promise<{ title: string; pages: Page[]; mime: string }> {
  let url = await assertPublicUrl(raw);
  let res: Response | null = null;
  // Redirects are followed by hand so that each hop is checked too.
  for (let hop = 0; hop < 5; hop++) {
    res = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { "user-agent": "Mozilla/5.0 (compatible; lector)", accept: "text/html,application/pdf,text/plain;q=0.9" } });
    if (res.status < 300 || res.status >= 400) break;
    const next = res.headers.get("location");
    if (!next) break;
    url = await assertPublicUrl(new URL(next, url).toString());
  }
  if (!res || !res.ok) throw new IngestError(`No se pudo descargar (${res?.status ?? "sin respuesta"}).`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new IngestError("El documento es demasiado grande.");
  const mime = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  const buffer = new Uint8Array(await res.arrayBuffer());
  if (buffer.byteLength > MAX_BYTES) throw new IngestError("El documento es demasiado grande.");
  if (mime === "application/pdf" || url.pathname.toLowerCase().endsWith(".pdf")) return { title: url.pathname.split("/").pop() ?? url.hostname, pages: await pdfPages(buffer), mime: "application/pdf" };
  const decoded = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
  if (mime.includes("html") || /<html[\s>]/i.test(decoded.slice(0, 2000))) {
    const { title, text } = htmlToText(decoded);
    if (text.length < 200) throw new IngestError("La página apenas tiene texto legible.");
    return { title: title || url.hostname, pages: [{ text, locator: null }], mime: "text/html" };
  }
  return { title: url.hostname, pages: [{ text: decoded.trim(), locator: null }], mime: mime || "text/plain" };
}

export interface Chunk {
  position: number;
  text: string;
  locator: string | null;
}

/**
 * Passages of about `size` characters, cut at paragraph or sentence boundaries, each starting with
 * the tail of the previous one so an idea split across a boundary is still found.
 */
export function chunkPages(pages: Page[], size = 900, overlap = 120): Chunk[] {
  const out: Chunk[] = [];
  for (const page of pages) {
    const units = page.text
      .split(/\n{2,}/)
      .flatMap((p) => (p.length > size ? (p.match(/[^.!?\n]+[.!?]*\s*/g) ?? [p]) : [p]))
      .flatMap((u) => (u.length > size ? (u.match(new RegExp(`[\\s\\S]{1,${size}}`, "g")) ?? [u]) : [u]))
      .map((u) => u.trim())
      .filter(Boolean);
    let current = "";
    const flush = () => {
      if (current.trim().length >= 40) out.push({ position: out.length, text: current.trim(), locator: page.locator });
    };
    for (const u of units) {
      if (current && current.length + u.length + 1 > size) {
        flush();
        current = current.slice(-overlap).replace(/^\S*\s/, "") + " " + u;
      } else current = current ? `${current}\n${u}` : u;
    }
    flush();
  }
  return out;
}
