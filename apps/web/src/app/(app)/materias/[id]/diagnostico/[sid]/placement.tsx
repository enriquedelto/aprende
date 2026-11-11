"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { finishPlacementAction, placementAnswerAction, placementStepAction } from "@/actions/learn";
import { isAnswered, ItemInput, type ItemResponse } from "@/components/items/item-input";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/errors";

type PStep = NonNullable<Awaited<ReturnType<typeof placementStepAction>>>;

/**
 * Placement test: no hints, no solutions and no feedback per question, because it measures where
 * to start. "No lo sé" is a valid and useful answer.
 */
export function Placement({ subjectId, sessionId, subjectTitle }: { subjectId: string; sessionId: string; subjectTitle: string }) {
  const [step, setStep] = useState<PStep | null>(null);
  const [value, setValue] = useState<ItemResponse | null>(null);
  const [busy, setBusy] = useState(true);
  const [result, setResult] = useState<{ known: number; unknown: number; questions: number } | null>(null);
  const started = useRef(false);

  const load = async () => {
    setBusy(true);
    try {
      const next = await placementStepAction(sessionId);
      if (next) {
        setStep(next);
        setValue(null);
      } else setResult(await finishPlacementAction(sessionId, subjectId));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = async (response: ItemResponse) => {
    if (!step) return;
    setBusy(true);
    try {
      await placementAnswerAction(sessionId, step.sessionItemId, response, null);
      await load();
    } catch (e) {
      toast.error(errorText(e));
      setBusy(false);
    }
  };

  if (result)
    return (
      <div className="mx-auto max-w-xl space-y-4 py-10 text-center">
        <h1 className="text-3xl font-semibold">Diagnóstico terminado</h1>
        <p className="text-ink-2">
          Con {result.questions} pregunta{result.questions === 1 ? "" : "s"}: {result.known} concepto{result.known === 1 ? "" : "s"} que probablemente ya dominas y {result.unknown} por aprender.
        </p>
        <p className="text-sm text-ink-2">Lo que respondiste bien queda demostrado. Lo que solo se deduce empieza con ventaja, pero tendrás que demostrarlo antes de que desbloquee lo siguiente.</p>
        <Button asChild size="lg">
          <Link href={`/materias/${subjectId}`}>Ver la materia</Link>
        </Button>
      </div>
    );

  if (!step)
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="size-6 animate-spin text-ink-3" />
      </div>
    );

  const payload = step.item.payload as Record<string, unknown>;
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <p className="text-sm text-ink-2">
        Diagnóstico de {subjectTitle} · pregunta {step.asked + 1} de un máximo de {step.max}
      </p>
      <div className="text-lg">
        <Markdown text={String(payload.prompt ?? "")} />
      </div>
      <ItemInput key={step.sessionItemId} type={step.item.type} payload={payload} value={value} onChange={setValue} disabled={busy} />
      <div className="flex gap-2">
        <Button variant="outline" size="lg" disabled={busy} onClick={() => send(emptyFor(step.item.type))}>
          No lo sé
        </Button>
        <Button size="lg" className="flex-1" disabled={busy || !isAnswered(step.item.type, payload, value)} onClick={() => value && send(value)}>
          {busy ? <Loader2 className="animate-spin" /> : null} Responder
        </Button>
      </div>
    </div>
  );
}

const emptyFor = (type: string): ItemResponse =>
  ({ mcq: { choice: "" }, multi: { choices: [] }, tf: { value: false }, cloze: { blanks: {} }, short: { text: "" }, numeric: { text: "" }, math: { expression: "" }, order: { order: [] }, match: { pairs: {} }, explain: { text: "" }, worked: { steps: {} }, error: { line: -1 }, code: { code: "", results: [] } })[type] ?? {};
