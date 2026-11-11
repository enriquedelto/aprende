"use client";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { addConceptAction, addObjectiveAction, deleteConceptAction, prerequisiteAction, updateConceptAction } from "@/actions/learn";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { submitForm } from "@/lib/forms";
import { useSafeTransition } from "@/lib/use-safe-transition";

interface Props {
  subjectId: string;
  index: number;
  concept: { id: string; title: string; summary: string; prerequisites: string[] };
  objectives: string[];
  all: { id: string; title: string }[];
}

export function ConceptEditor({ subjectId, index, concept, objectives, all }: Props) {
  const [pending, start] = useSafeTransition();
  const others = all.filter((a) => a.id !== concept.id);
  return (
    <details className="rounded-card border border-line bg-card">
      <summary className="flex cursor-pointer items-center gap-3 px-4 py-3">
        <span className="num w-6 text-sm font-semibold text-ink-3">{index}</span>
        <span className="flex-1 font-medium">{concept.title}</span>
        <span className="text-sm text-ink-3">
          {objectives.length} objetivo{objectives.length === 1 ? "" : "s"}
          {concept.prerequisites.length ? ` · ${concept.prerequisites.length} prerrequisito${concept.prerequisites.length === 1 ? "" : "s"}` : ""}
        </span>
      </summary>
      <div className="space-y-5 border-t border-line p-4">
        <form className="space-y-3" onSubmit={submitForm((fd) => start(async () => (await updateConceptAction(subjectId, concept.id, fd), void toast.success("Guardado"))))}>
          <Field label="Título">
            <Input name="title" defaultValue={concept.title} required maxLength={200} />
          </Field>
          <Field label="Resumen">
            <Textarea name="summary" defaultValue={concept.summary} maxLength={1000} />
          </Field>
          <Button type="submit" variant="soft" size="sm" disabled={pending}>
            Guardar
          </Button>
        </form>

        <div>
          <p className="mb-1 text-sm font-medium text-ink-2">Objetivos</p>
          <ul className="mb-2 list-disc space-y-0.5 pl-5 text-sm">
            {objectives.map((o, i) => (
              <li key={i}>{o}</li>
            ))}
          </ul>
          <form className="flex gap-2" onSubmit={submitForm((fd) => start(() => addObjectiveAction(subjectId, concept.id, fd)))}>
            <Input name="statement" aria-label="Nuevo objetivo" placeholder="Explica…, Calcula…, Distingue…" required maxLength={300} />
            <Button type="submit" variant="outline" disabled={pending}>
              Añadir
            </Button>
          </form>
        </div>

        {others.length ? (
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-ink-2">Hay que dominar antes</legend>
            <div className="grid gap-1 sm:grid-cols-2">
              {others.map((o) => {
                const on = concept.prerequisites.includes(o.id);
                return (
                  <label key={o.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={on} disabled={pending} onChange={() => start(() => prerequisiteAction(subjectId, o.id, concept.id, !on))} />
                    {o.title}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : null}

        <Button
          variant="ghost"
          size="sm"
          className="text-danger"
          disabled={pending}
          onClick={() => {
            if (window.confirm(`¿Borrar «${concept.title}» con su lección, sus preguntas y su historial? No se puede deshacer.`)) start(() => deleteConceptAction(subjectId, concept.id));
          }}
        >
          <Trash2 /> Borrar concepto
        </Button>
      </div>
    </details>
  );
}

export function AddConcept({ subjectId }: { subjectId: string }) {
  const [pending, start] = useSafeTransition();
  return (
    <details className="rounded-card border border-dashed border-line">
      <summary className="cursor-pointer px-4 py-3 font-medium text-accent">Añadir un concepto</summary>
      <form
        className="space-y-3 border-t border-line p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          start(async () => {
            await addConceptAction(subjectId, new FormData(form));
            form.reset();
          });
        }}
      >
        <Field label="Título">
          <Input name="title" required maxLength={200} />
        </Field>
        <Field label="Resumen">
          <Textarea name="summary" maxLength={1000} />
        </Field>
        <Field label="Objetivos" hint="Uno por línea. Si lo dejas vacío se crea uno genérico.">
          <Textarea name="objectives" />
        </Field>
        <Button type="submit" disabled={pending}>
          Añadir
        </Button>
      </form>
    </details>
  );
}
