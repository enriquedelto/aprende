"use client";
import { toast } from "sonner";
import { editItemAction, itemStatusAction, resolveReportAction } from "@/actions/learn";
import { solutionText } from "@/components/items/item-input";
import { Markdown } from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { submitForm } from "@/lib/forms";
import { useSafeTransition } from "@/lib/use-safe-transition";

interface Props {
  reportId: string | null;
  note: string;
  item: { id: string; type: string; payload: unknown; key: unknown; explanation: string; verifyNote: string | null };
}

/** One doubtful item: see question and key side by side, then approve, fix or retire it. */
export function ItemReview({ reportId, note, item }: Props) {
  const [pending, start] = useSafeTransition();
  const payload = item.payload as Record<string, unknown>;
  const key = item.key as Record<string, unknown>;

  const resolve = (action: "restore" | "retire") =>
    start(async () => {
      if (reportId) await resolveReportAction(reportId, action, action === "restore" ? "Aprobada tras revisarla" : "Retirada");
      else await itemStatusAction(item.id, action === "restore" ? "verified" : "retired");
      toast.success(action === "restore" ? "Aprobada: vuelve a preguntarse" : "Retirada");
    });

  return (
    <article className="space-y-3 rounded-card border border-line bg-card p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
        <Badge>{item.type}</Badge>
        <span>{note}</span>
      </div>
      <div>
        <p className="text-sm font-medium text-ink-2">Pregunta</p>
        <Markdown text={String(payload.prompt ?? "")} />
        {Array.isArray(payload.options) ? (
          <ul className="mt-1 list-disc pl-5 text-sm">
            {(payload.options as { id: string; text: string }[]).map((o) => (
              <li key={o.id}>{o.text}</li>
            ))}
          </ul>
        ) : null}
      </div>
      <div>
        <p className="text-sm font-medium text-ink-2">Solución según la clave</p>
        <Markdown text={solutionText(item.type, payload, key)} />
      </div>
      {item.verifyNote ? <p className="rounded-xl bg-mark-soft px-3 py-2 text-sm">{item.verifyNote}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending} onClick={() => resolve("restore")}>
          Es correcta: aprobar
        </Button>
        <Button size="sm" variant="outline" className="text-danger" disabled={pending} onClick={() => resolve("retire")}>
          Retirar
        </Button>
      </div>
      <details>
        <summary className="cursor-pointer text-sm text-accent">Corregirla a mano</summary>
        <form
          className="mt-3 space-y-3"
          onSubmit={submitForm((fd) =>
            start(async () => {
              await editItemAction(item.id, fd);
              if (reportId) await resolveReportAction(reportId, "restore", "Corregida a mano");
              toast.success("Corregida y aprobada");
            }),
          )}
        >
          <Field label="Pregunta (JSON)">
            <Textarea name="payload" className="min-h-32 font-mono text-sm" defaultValue={JSON.stringify(payload, null, 2)} spellCheck={false} />
          </Field>
          <Field label="Clave (JSON)">
            <Textarea name="key" className="min-h-24 font-mono text-sm" defaultValue={JSON.stringify(key, null, 2)} spellCheck={false} />
          </Field>
          <Field label="Explicación">
            <Input name="explanation" defaultValue={item.explanation} />
          </Field>
          <Button type="submit" size="sm" variant="soft" disabled={pending}>
            Guardar y aprobar
          </Button>
        </form>
      </details>
    </article>
  );
}
