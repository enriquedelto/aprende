"use client";
import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { addFlashcardAction } from "@/actions/learn";
import { LessonView, type LessonBlock } from "@/components/lesson-view";
import { TutorPanel } from "@/components/tutor-panel";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useSafeTransition } from "@/lib/use-safe-transition";

/** The lesson, with a way to ask the tutor about a selected passage. */
export function ConceptLesson({ conceptId, title, blocks }: { conceptId: string; title: string; blocks: unknown }) {
  const [thread, setThread] = useState<{ quote: string | null; key: number } | null>(null);
  const ask = () => {
    const selected = window.getSelection()?.toString().trim() ?? "";
    setThread({ quote: selected ? selected.slice(0, 600) : null, key: Date.now() });
  };
  return (
    <div className="space-y-5">
      <LessonView title={title} blocks={blocks as LessonBlock[]} />
      <div className="prose-lesson mx-auto space-y-3">
        <Button variant="outline" onClick={ask}>
          <MessageCircle /> Preguntar al tutor
        </Button>
        <p className="text-sm text-ink-3">Selecciona antes un fragmento de la lección para preguntar sobre él.</p>
        {thread ? <TutorPanel key={thread.key} conceptId={conceptId} quote={thread.quote} /> : null}
      </div>
    </div>
  );
}

/** A card of your own: a question and its answer. It is scheduled like any other objective. */
export function FlashcardForm({ conceptId, subjectId }: { conceptId: string; subjectId: string }) {
  const [pending, start] = useSafeTransition();
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  return (
    <form
      className="grid items-end gap-3 rounded-card border border-dashed border-line p-4 sm:grid-cols-[1fr_1fr_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const fd = new FormData();
          fd.set("front", front);
          fd.set("back", back);
          await addFlashcardAction(conceptId, subjectId, fd);
          setFront("");
          setBack("");
          toast.success("Tarjeta añadida");
        });
      }}
    >
      <Field label="Tu pregunta">
        <Input value={front} onChange={(e) => setFront(e.target.value)} required maxLength={300} />
      </Field>
      <Field label="Respuesta">
        <Input value={back} onChange={(e) => setBack(e.target.value)} required maxLength={300} />
      </Field>
      <Button type="submit" variant="soft" className="h-11" disabled={pending}>
        Añadir tarjeta
      </Button>
    </form>
  );
}
