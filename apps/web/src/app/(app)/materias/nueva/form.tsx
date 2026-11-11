"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { createSubjectAction } from "@/actions/learn";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { submitForm } from "@/lib/forms";
import { useSafeTransition } from "@/lib/use-safe-transition";

export function NewSubjectForm() {
  const [pending, start] = useSafeTransition();
  const [mode, setMode] = useState<"ai" | "empty">("ai");
  return (
    <Card className="max-w-xl">
      <form onSubmit={submitForm((fd) => start(() => createSubjectAction(fd)))} className="space-y-4">
        <input type="hidden" name="mode" value={mode} />
        <Field label={mode === "ai" ? "Tema" : "Título de la materia"} hint={mode === "ai" ? "Sé concreto: «Estadística inferencial para leer artículos científicos» funciona mejor que «Estadística»." : undefined}>
          <Input name="topic" required autoFocus maxLength={200} />
        </Field>
        {mode === "ai" ? (
          <>
            <Field label="Profundidad">
              <Select name="depth" defaultValue="standard">
                <option value="simple">Esencial (unos 10 conceptos)</option>
                <option value="standard">Completa (unos 20 conceptos)</option>
                <option value="deep">A fondo (30 o más conceptos)</option>
              </Select>
            </Field>
            <Field label="Qué sabes ya y para qué lo quieres" hint="Opcional. Ayuda a ajustar el punto de partida y los ejemplos.">
              <Textarea name="notes" maxLength={1000} />
            </Field>
          </>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Meta" hint="Opcional.">
            <Input name="goal" placeholder="Aprobar el examen, leer un libro…" maxLength={200} />
          </Field>
          <Field label="Fecha límite" hint="Opcional.">
            <Input name="deadline" type="date" />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {pending && mode === "ai" ? "Preparando el mapa (puede tardar un minuto)…" : mode === "ai" ? "Crear el mapa de conceptos" : "Crear materia vacía"}
          </Button>
          <button type="button" className="text-sm text-accent hover:underline" onClick={() => setMode((m) => (m === "ai" ? "empty" : "ai"))}>
            {mode === "ai" ? "Prefiero crearla vacía y añadir yo los conceptos" : "Prefiero que se genere el mapa"}
          </button>
        </div>
      </form>
    </Card>
  );
}
