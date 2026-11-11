/**
 * Minimal, safe markdown → React (no HTML injection): headings, lists, bold/italic, inline code,
 * links (http/https and internal), simple tables, paragraphs, fenced code, and LaTeX between
 * $…$ or $$…$$ rendered with KaTeX (its output is trusted markup; the input never is).
 */
import katex from "katex";
import { Fragment } from "react";

function tex(source: string, display: boolean, key: string) {
  let html: string;
  try {
    html = katex.renderToString(source, { displayMode: display, throwOnError: false, trust: false, strict: "ignore" });
  } catch {
    return <code key={key}>{source}</code>;
  }
  return display ? <div key={key} className="overflow-x-auto py-1" dangerouslySetInnerHTML={{ __html: html }} /> : <span key={key} dangerouslySetInnerHTML={{ __html: html }} />;
}

function inline(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\$[^$\n]+\$|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${key}-${i++}`;
    if (t.startsWith("$")) out.push(tex(t.slice(1, -1), false, k));
    else if (t.startsWith("**")) out.push(<strong key={k}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k} className="rounded bg-paper-2 px-1 text-[0.9em]">{t.slice(1, -1)}</code>);
    else if (t.startsWith("[")) {
      const [, label, href] = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/)!;
      out.push(
        <a key={k} href={href} className="text-accent underline" {...(href!.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          {label}
        </a>,
      );
    } else out.push(<em key={k}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const LIST = /^\s*([-*•]|\d+[.)])\s+/;
const FENCE = "```";

export function Markdown({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const k = `b${i}`;
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.trim().startsWith(FENCE)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith(FENCE)) code.push(lines[i++]!);
      i++;
      blocks.push(
        <pre key={k} className="overflow-x-auto rounded-xl bg-paper-2 p-3 text-sm">
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }
    if (line.trim().startsWith("$$")) {
      const body: string[] = [line.trim().slice(2)];
      while (!body[body.length - 1]!.trimEnd().endsWith("$$") && i + 1 < lines.length) body.push(lines[++i]!);
      i++;
      blocks.push(tex(body.join("\n").replace(/\$\$\s*$/, ""), true, k));
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const level = h[1]!.length;
      blocks.push(level <= 2 ? <h3 key={k} className="mt-3 text-lg font-semibold">{inline(h[2]!, k)}</h3> : <h4 key={k} className="mt-2 font-semibold">{inline(h[2]!, k)}</h4>);
      i++;
      continue;
    }
    if (LIST.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items: string[] = [];
      while (i < lines.length && LIST.test(lines[i]!)) items.push(lines[i++]!.replace(LIST, ""));
      const L = ordered ? "ol" : "ul";
      blocks.push(
        <L key={k} className={`${ordered ? "list-decimal" : "list-disc"} space-y-0.5 pl-5`}>
          {items.map((it, j) => (
            <li key={j}>{inline(it, `${k}-${j}`)}</li>
          ))}
        </L>,
      );
      continue;
    }
    if (/^\s*\|/.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i]!)) {
        const cells = lines[i++]!.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
      }
      blocks.push(
        <div key={k} className="overflow-x-auto">
          <table className="w-full text-sm">
            <tbody>
              {rows.map((r, j) => (
                <tr key={j} className={j === 0 ? "font-semibold" : "border-t border-line"}>
                  {r.map((c, n) => (
                    <td key={n} className="px-2 py-1">
                      {inline(c, `${k}-${j}-${n}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !/^(#{1,4}\s|\s*\|)/.test(lines[i]!) && !LIST.test(lines[i]!) && !lines[i]!.trim().startsWith(FENCE) && !lines[i]!.trim().startsWith("$$")) para.push(lines[i++]!);
    blocks.push(
      <p key={k}>
        {para.map((p, j) => (
          <Fragment key={j}>
            {j ? <br /> : null}
            {inline(p, `${k}-${j}`)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return <div className={`space-y-2 leading-relaxed ${className ?? ""}`}>{blocks}</div>;
}
