"use client";
/**
 * The study session. One step at a time: lesson (if the concept is new) → question → confidence →
 * answer → feedback. The solution arrives from the server only after the answer is in.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CircleHelp, Eye, Flag, Lightbulb, Loader2, MessageCircle, X } from "lucide-react";
import { toast } from "sonner";
import { finishExamAction, finishSessionAction, hintAction, lessonSeenAction, reportItemAction, sessionQueueAction, skipStepAction } from "@/actions/learn";
import { isAnswered, ItemInput, solutionText, type ItemResponse } from "@/components/items/item-input";
import { LessonView, type LessonBlock } from "@/components/lesson-view";
import { Markdown } from "@/components/markdown";
import { TutorPanel } from "@/components/tutor-panel";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/errors";
import { newClientId, sendOrQueue } from "@/lib/offline-queue";
import { cn } from "@/lib/utils";

export interface Step {
  sessionItemId: string;
  position: number;
  kind: string;
  conceptId: string;
  reason: string;
  detail: Record<string, unknown>;
  item: { id: string; type: string; payload: unknown; hintCount: number; transfer: boolean };
  lesson: { title: string; blocks: unknown } | null;
  unaidedOnly: boolean;
}

interface Feedback {
  attemptId: string;
  grade: { status: "graded"; score: number; correct: boolean; parts?: { id: string; correct: boolean; expected?: string }[] } | { status: "pending" };
  solution: { key: Record<string, unknown>; explanation: string };
  stage: string | null;
  stageChanged: boolean;
  nextDueAt: string | null;
  requeued: boolean;
  misconception: string | null;
}

const CONFIDENCE = [
  { value: 0.25, label: "Adivino" },
  { value: 0.5, label: "Dudo" },
  { value: 0.75, label: "Bastante seguro" },
  { value: 0.95, label: "Seguro" },
];

const KIND_LABEL: Record<string, string> = { review: "Repaso", practice: "Práctica", new: "Nuevo", mastery_check: "Comprobación sin ayuda", transfer: "Transferencia", relearn: "Otra vez", exam: "Examen", diagnostic: "Diagnóstico" };
const STAGE_LABEL: Record<string, string> = { unseen: "sin ver", seen: "visto", practiced: "practicado", demonstrated: "demostrado", retained: "retenido", deep: "profundo" };

/** A response of the right shape for "show me the solution" when nothing was entered. */
const emptyResponse = (type: string): ItemResponse =>
  ({ mcq: { choice: "" }, multi: { choices: [] }, tf: { value: false }, cloze: { blanks: {} }, short: { text: "" }, numeric: { text: "" }, math: { expression: "" }, order: { order: [] }, match: { pairs: {} }, explain: { text: "" }, worked: { steps: {} }, error: { line: -1 }, code: { code: "", results: [] } })[type] ?? {};

function dueText(iso: string | null) {
  if (!iso) return null;
  const days = (new Date(iso).getTime() - Date.now()) / 86_400_000;
  if (days < 1 / 24) return "volverá en esta misma sesión o muy pronto";
  if (days < 1) return "volverá hoy o mañana";
  if (days < 45) return `volverá en ${Math.round(days)} ${Math.round(days) === 1 ? "día" : "días"}`;
  return `volverá en unos ${Math.round(days / 30)} meses`;
}

export function Player(props: { sessionId: string; subjectId: string; mode: "session" | "exam"; examId?: string; initialQueue: Step[]; reasons: Record<string, string>; concepts: Record<string, string> }) {
  const router = useRouter();
  const [queue, setQueue] = useState<Step[]>(props.initialQueue);
  const [total] = useState(props.initialQueue.length);
  const [doneCount, setDoneCount] = useState(0);
  const step = queue[0] ?? null;

  const [phase, setPhase] = useState<"lesson" | "question" | "feedback" | "saved" | "finished">(step?.lesson ? "lesson" : step ? "question" : "finished");
  const [value, setValue] = useState<ItemResponse | null>(null);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [hints, setHints] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [queuedOffline, setQueuedOffline] = useState(false);
  const [tutor, setTutor] = useState(false);
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof finishSessionAction>> | null>(null);
  const shownAt = useRef(Date.now());
  const finishing = useRef(false);

  const reset = useCallback((next: Step | null) => {
    setValue(null);
    setConfidence(null);
    setHints([]);
    setFeedback(null);
    setQueuedOffline(false);
    setTutor(false);
    shownAt.current = Date.now();
    setPhase(next?.lesson ? "lesson" : next ? "question" : "finished");
  }, []);

  const finish = useCallback(async () => {
    if (finishing.current) return;
    finishing.current = true;
    try {
      if (props.mode === "exam" && props.examId) {
        await finishExamAction(props.examId, props.subjectId);
        router.replace(`/materias/${props.subjectId}/examen/${props.examId}`);
      } else setSummary(await finishSessionAction(props.sessionId));
    } catch (e) {
      toast.error(errorText(e));
    }
  }, [props, router]);

  useEffect(() => {
    if (phase === "finished") void finish();
  }, [phase, finish]);

  const advance = useCallback(async () => {
    setDoneCount((n) => n + 1);
    let next = queue.slice(1);
    try {
      // The server may have added steps (a missed item again, a mastery check): ask for the real queue.
      if (navigator.onLine) next = (await sessionQueueAction(props.sessionId)) as Step[];
    } catch {
      /* offline: keep going with what is already loaded */
    }
    setQueue(next);
    reset(next[0] ?? null);
  }, [queue, props.sessionId, reset]);

  const submit = useCallback(
    async (revealed: boolean) => {
      if (!step || busy) return;
      setBusy(true);
      try {
        const body = { sessionItemId: step.sessionItemId, response: value ?? emptyResponse(step.item.type), confidence: revealed ? null : confidence, hintsUsed: hints.length, solutionRevealed: revealed, latencyMs: Date.now() - shownAt.current, clientId: newClientId(), at: new Date().toISOString() };
        const r = await sendOrQueue<Feedback>("/api/answer", body);
        if (r.queued || !r.data) {
          setQueuedOffline(true);
          setPhase("saved");
        } else if (props.mode === "exam") setPhase("saved");
        else {
          setFeedback(r.data);
          setPhase("feedback");
        }
      } catch (e) {
        toast.error(errorText(e));
      } finally {
        setBusy(false);
      }
    },
    [step, busy, value, confidence, hints.length, props.mode],
  );

  const askHint = async () => {
    if (!step) return;
    try {
      const h = await hintAction(step.sessionItemId, hints.length);
      if (h.hint) setHints((x) => [...x, h.hint!]);
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const report = async () => {
    if (!step) return;
    const note = window.prompt("¿Qué está mal en esta pregunta? Se retirará hasta que la revises.");
    if (note == null) return;
    await reportItemAction(step.item.id, note);
    await skipStepAction(step.sessionItemId);
    toast.success("Pregunta retirada para revisión");
    await advance();
  };

  /* ------------------------------- finished ------------------------------ */
  if (!step || phase === "finished") {
    if (props.mode === "exam") return <Centered><Loader2 className="size-6 animate-spin text-ink-3" /><p className="text-ink-2">Cerrando el examen…</p></Centered>;
    if (!summary) return <Centered><Loader2 className="size-6 animate-spin text-ink-3" /></Centered>;
    const acc = summary.firstTryAccuracy;
    return (
      <Centered>
        <h1 className="text-3xl font-semibold">Sesión terminada</h1>
        <dl className="grid w-full max-w-md grid-cols-2 gap-3 text-left">
          <Stat label="Objetivos trabajados" value={summary.objectives} />
          <Stat label="Acierto al primer intento" value={acc == null ? "—" : `${Math.round(acc * 100)} %`} />
          <Stat label="Nuevos" value={summary.newIntroduced} />
          <Stat label="Repasos" value={summary.reviews} />
        </dl>
        {acc != null && acc < 0.6 ? <p className="max-w-md text-sm text-ink-2">Fallar al intentar recordar también enseña: lo que hoy no salió volverá antes.</p> : null}
        {summary.pendingGrades ? <p className="max-w-md text-sm text-ink-2">{summary.pendingGrades} respuesta(s) abiertas esperan corrección; contarán cuando estén corregidas.</p> : null}
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href={`/materias/${props.subjectId}`}>Ver progreso</Link>
          </Button>
          <Button asChild>
            <Link href="/">Inicio</Link>
          </Button>
        </div>
      </Centered>
    );
  }

  const payload = step.item.payload as Record<string, unknown>;
  const conceptTitle = props.concepts[step.conceptId] ?? "";
  const progress = total ? Math.min(1, doneCount / Math.max(total, doneCount + queue.length)) : 0;

  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4 pb-10 pt-4">
      <header className="mb-5 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon-sm" aria-label="Salir de la sesión">
          <Link href={`/materias/${props.subjectId}`}>
            <X />
          </Link>
        </Button>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-paper-2" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${progress * 100}%` }} />
        </div>
        <span className="num text-sm text-ink-2">{queue.length}</span>
      </header>

      {phase === "lesson" && step.lesson ? (
        <div className="space-y-6">
          <LessonView title={step.lesson.title} blocks={step.lesson.blocks as LessonBlock[]} />
          <div className="mx-auto flex max-w-[68ch] flex-col gap-2">
            <Button
              size="lg"
              onClick={async () => {
                await lessonSeenAction(step.conceptId, props.sessionId).catch(() => undefined);
                shownAt.current = Date.now();
                setPhase("question");
                window.scrollTo({ top: 0 });
              }}
            >
              Ya lo he leído: preguntadme
            </Button>
            <p className="text-center text-sm text-ink-2">Ahora vienen preguntas sobre lo que acabas de leer. Responder de memoria es lo que lo fija.</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-5">
          <div>
            <p className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
              <span className={cn("rounded-full px-2 py-0.5 font-medium", step.unaidedOnly ? "bg-mark-soft text-ink" : "bg-accent-soft text-accent")}>{KIND_LABEL[step.kind] ?? step.kind}</span>
              <span>{conceptTitle}</span>
            </p>
            {props.reasons[step.reason] ? (
              <details className="mt-1 text-sm text-ink-3">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1 hover:text-ink-2">
                  <CircleHelp className="size-3.5" /> ¿Por qué esta pregunta ahora?
                </summary>
                <p className="mt-1 text-ink-2">
                  {props.reasons[step.reason]}{" "}
                  {Array.isArray(step.detail.evidence) ? (
                    <Link href="/ajustes/evidencia" className="underline">
                      Evidencia: {(step.detail.evidence as string[]).join(", ")}
                    </Link>
                  ) : null}
                </p>
              </details>
            ) : null}
          </div>

          <div className="text-lg">
            <Markdown text={String(payload.prompt ?? "")} />
          </div>

          <ItemInput key={step.sessionItemId} type={step.item.type} payload={payload} value={value} onChange={setValue} disabled={phase !== "question" || busy} />

          {hints.length ? (
            <ul className="space-y-1 rounded-xl bg-mark-soft px-4 py-3 text-sm">
              {hints.map((h, i) => (
                <li key={i}>
                  <span className="font-semibold">Pista {i + 1}:</span> {h}
                </li>
              ))}
            </ul>
          ) : null}

          {phase === "question" ? (
            <div className="mt-auto space-y-3">
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-ink-2">¿Cómo de seguro estás? (antes de ver la solución)</legend>
                <div className="grid grid-cols-4 gap-1.5">
                  {CONFIDENCE.map((c) => (
                    <button key={c.value} type="button" aria-pressed={confidence === c.value} onClick={() => setConfidence(c.value)} className={cn("rounded-xl border border-line bg-card px-1 py-2 text-xs font-medium hover:bg-paper-2 sm:text-sm", confidence === c.value && "border-accent bg-accent-soft text-accent")}>
                      {c.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <Button size="lg" className="w-full" disabled={busy || confidence == null || !isAnswered(step.item.type, payload, value)} onClick={() => submit(false)}>
                {busy ? <Loader2 className="animate-spin" /> : null} Responder
              </Button>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                {step.unaidedOnly ? (
                  <span className="text-ink-3">Sin pistas ni solución: es una comprobación.</span>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {hints.length < step.item.hintCount ? (
                      <Button variant="ghost" size="sm" onClick={askHint}>
                        <Lightbulb /> Pista {hints.length ? `(${hints.length}/${step.item.hintCount})` : ""}
                      </Button>
                    ) : null}
                    <Button variant="ghost" size="sm" onClick={() => setTutor((t) => !t)}>
                      <MessageCircle /> Tutor
                    </Button>
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => submit(true)}>
                      <Eye /> Ver solución
                    </Button>
                  </div>
                )}
                <Button variant="ghost" size="sm" className="text-ink-3" onClick={report}>
                  <Flag /> Está mal
                </Button>
              </div>
              {hints.length && !step.unaidedOnly ? <p className="text-xs text-ink-3">Con pistas la respuesta cuenta menos; si ves la solución, no cuenta como prueba.</p> : null}
            </div>
          ) : null}

          {phase === "saved" ? (
            <div className="mt-auto space-y-3">
              <p className="rounded-xl bg-paper-2 px-4 py-3 text-sm text-ink-2">{queuedOffline ? "Sin conexión: la respuesta está guardada en este dispositivo y se corregirá al volver la conexión." : "Respuesta guardada. Verás los resultados al terminar el examen."}</p>
              <Button size="lg" className="w-full" onClick={advance}>
                Siguiente
              </Button>
            </div>
          ) : null}

          {phase === "feedback" && feedback ? (
            <div className="mt-auto space-y-3">
              <FeedbackCard feedback={feedback} type={step.item.type} payload={payload} dueText={dueText(feedback.nextDueAt)} />
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setTutor((t) => !t)}>
                  <MessageCircle /> Preguntar al tutor
                </Button>
                <Button size="lg" className="flex-1" autoFocus onClick={advance}>
                  Siguiente
                </Button>
              </div>
            </div>
          ) : null}

          {tutor && !step.unaidedOnly ? <TutorPanel conceptId={step.conceptId} itemId={phase === "question" ? step.item.id : null} /> : null}
        </div>
      )}
    </div>
  );
}

function FeedbackCard({ feedback, type, payload, dueText }: { feedback: Feedback; type: string; payload: Record<string, unknown>; dueText: string | null }) {
  const g = feedback.grade;
  const pending = g.status === "pending";
  const correct = !pending && g.correct;
  const partial = !pending && !g.correct && g.score > 0;
  return (
    <div className={cn("space-y-2 rounded-card border p-4", pending ? "border-line bg-paper-2" : correct ? "border-ok bg-ok-soft" : "border-danger bg-danger-soft")} role="status">
      <p className="flex items-center gap-2 font-semibold">
        {pending ? null : correct ? <Check className="size-5 text-ok" /> : <X className="size-5 text-danger" />}
        {pending ? "Guardada: se corregirá con la rúbrica" : correct ? "Correcto" : partial ? `Parcial (${Math.round(g.score * 100)} %)` : "No es correcto"}
      </p>
      {!correct ? (
        <div>
          <p className="text-sm font-medium text-ink-2">{pending ? "Respuesta modelo" : "Solución"}</p>
          <Markdown text={solutionText(type, payload, feedback.solution.key)} />
        </div>
      ) : null}
      {feedback.solution.explanation ? <Markdown className="text-sm" text={feedback.solution.explanation} /> : null}
      {feedback.misconception ? <p className="text-sm"><span className="font-medium">Posible confusión:</span> {feedback.misconception}</p> : null}
      <p className="text-sm text-ink-2">
        {feedback.stageChanged && feedback.stage ? `El concepto pasa a «${STAGE_LABEL[feedback.stage] ?? feedback.stage}». ` : ""}
        {feedback.requeued ? "Volverá a salir en esta sesión con otra pregunta. " : ""}
        {dueText && !feedback.requeued ? `Este objetivo ${dueText}.` : ""}
      </p>
    </div>
  );
}

const Centered = ({ children }: { children: React.ReactNode }) => <div className="mx-auto flex min-h-dvh max-w-2xl flex-col items-center justify-center gap-5 px-4 text-center">{children}</div>;

const Stat = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="rounded-card border border-line bg-card p-3">
    <dd className="num text-2xl font-semibold">{value}</dd>
    <dt className="text-sm text-ink-2">{label}</dt>
  </div>
);
