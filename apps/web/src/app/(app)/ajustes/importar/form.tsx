"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { errorText } from "@/lib/errors";

export function ImportForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const submit = async (form: HTMLFormElement) => {
    setBusy(true);
    try {
      const res = await fetch("/api/import", { method: "POST", body: new FormData(form) });
      const data = (await res.json().catch(() => ({}))) as { error?: string; subjectId?: string; imported?: number; skipped?: number };
      if (!res.ok || !data.subjectId) throw new Error(data.error ?? "No se pudo importar");
      toast.success(`${data.imported} tarjetas importadas${data.skipped ? ` · ${data.skipped} sin texto en las dos caras se han omitido` : ""}`);
      router.push(`/materias/${data.subjectId}`);
    } catch (e) {
      toast.error(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Card className="max-w-xl">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <Field label="Nombre de la materia">
          <Input name="title" placeholder="Por defecto, el nombre del archivo" maxLength={200} />
        </Field>
        <Field label="Paquete .apkg o texto exportado (.txt)">
          <Input name="file" type="file" accept=".apkg,.txt,.tsv,.csv,text/plain" className="py-2" />
        </Field>
        <Field label="O pega aquí el contenido" hint="Una tarjeta por línea: pregunta, tabulador, respuesta.">
          <Textarea name="text" className="min-h-32 font-mono text-sm" spellCheck={false} />
        </Field>
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null} Importar
        </Button>
      </form>
    </Card>
  );
}
