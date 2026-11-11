"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteSourceAction } from "@/actions/sources";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { errorText } from "@/lib/errors";
import { useSafeTransition } from "@/lib/use-safe-transition";
import { cn } from "@/lib/utils";

const KINDS = [
  ["pdf", "PDF"],
  ["url", "Página web"],
  ["note", "Apuntes"],
  ["video", "Vídeo"],
] as const;

export function AddSource({ subjectId }: { subjectId: string }) {
  const router = useRouter();
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("pdf");
  const [busy, setBusy] = useState(false);

  const submit = async (form: HTMLFormElement) => {
    setBusy(true);
    try {
      const fd = new FormData(form);
      fd.set("subjectId", subjectId);
      fd.set("kind", kind);
      const res = await fetch("/api/sources", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "No se pudo añadir");
      toast.success("Añadida. Se está procesando.");
      form.reset();
      router.refresh();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="max-w-2xl">
      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Tipo de fuente">
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={cn("rounded-full border border-line px-3 py-1.5 text-sm font-medium", kind === k ? "border-accent bg-accent text-accent-ink" : "bg-card hover:bg-paper-2")}>
            {label}
          </button>
        ))}
      </div>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        {kind === "pdf" ? (
          <Field label="Archivo PDF" hint="Hasta 25 MB. Tiene que tener texto: un PDF escaneado no sirve.">
            <Input name="file" type="file" accept="application/pdf,.pdf" required className="py-2" />
          </Field>
        ) : null}
        {kind === "url" ? (
          <Field label="Dirección">
            <Input name="uri" type="url" placeholder="https://…" required />
          </Field>
        ) : null}
        {kind === "video" ? (
          <Field label="Enlace del vídeo" hint="Opcional, para acordarte de cuál es.">
            <Input name="uri" type="url" placeholder="https://…" />
          </Field>
        ) : null}
        {kind === "note" || kind === "video" ? (
          <Field label={kind === "video" ? "Transcripción" : "Texto"} hint={kind === "video" ? "Pega aquí la transcripción: la aplicación no la descarga por ti." : undefined}>
            <Textarea name="text" className="min-h-40" required />
          </Field>
        ) : null}
        <Field label="Título" hint="Opcional.">
          <Input name="title" maxLength={200} />
        </Field>
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null} Añadir fuente
        </Button>
      </form>
    </Card>
  );
}

export function DeleteSource({ sourceId, subjectId, title }: { sourceId: string; subjectId: string; title: string }) {
  const [pending, start] = useSafeTransition();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Borrar ${title}`}
      disabled={pending}
      onClick={() => {
        if (window.confirm(`¿Borrar «${title}»? El contenido ya generado se conserva, pero pierde su cita.`)) start(() => deleteSourceAction(sourceId, subjectId));
      }}
    >
      <Trash2 />
    </Button>
  );
}
