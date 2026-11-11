"use client";
import { Loader2 } from "lucide-react";
import { importCardsAction } from "@/actions/sources";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { submitForm } from "@/lib/forms";
import { useSafeTransition } from "@/lib/use-safe-transition";

export function ImportForm() {
  const [pending, start] = useSafeTransition();
  return (
    <Card className="max-w-xl">
      <form className="space-y-4" onSubmit={submitForm((fd) => start(() => importCardsAction(fd)))}>
        <Field label="Nombre de la materia">
          <Input name="title" placeholder="Importado de Anki" maxLength={200} />
        </Field>
        <Field label="Archivo .txt exportado">
          <Input name="file" type="file" accept=".txt,.tsv,.csv,text/plain" className="py-2" />
        </Field>
        <Field label="O pega aquí el contenido" hint="Una tarjeta por línea: pregunta, tabulador, respuesta.">
          <Textarea name="text" className="min-h-32 font-mono text-sm" spellCheck={false} />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null} Importar
        </Button>
      </form>
    </Card>
  );
}
