"use client";
/** Small buttons that call a server action and report the outcome. */
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button, type buttonVariants } from "@/components/ui/button";
import { useSafeTransition } from "@/lib/use-safe-transition";
import type { VariantProps } from "class-variance-authority";
import { createExamAction, generateConceptAction, gradePendingAction, queueGenerationAction, rebuildAction, skipConceptAction, startPlacementAction, startSessionAction } from "@/actions/learn";

type BtnProps = VariantProps<typeof buttonVariants> & { className?: string; children: React.ReactNode };

function useAction() {
  const [pending, start] = useSafeTransition();
  return { pending, start };
}

export function StartSessionButton({ subjectId, minutes, children, ...p }: BtnProps & { subjectId: string; minutes?: number }) {
  const { pending, start } = useAction();
  return (
    <Button
      {...p}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await startSessionAction(subjectId, minutes);
          if (r && !r.sessionId) toast.info(r.waitingForContent ? "Aún se está preparando el contenido. Vuelve en unos minutos o genera un concepto ahora." : "No hay nada pendiente ahora mismo. Lo próximo llegará cuando toque repasar.");
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : null}
      {children}
    </Button>
  );
}

export function PlacementButton({ subjectId, children, ...p }: BtnProps & { subjectId: string }) {
  const { pending, start } = useAction();
  return (
    <Button {...p} disabled={pending} onClick={() => start(() => startPlacementAction(subjectId))}>
      {pending ? <Loader2 className="animate-spin" /> : null}
      {children}
    </Button>
  );
}

export function ExamButton({ subjectId, questions = 15, children, ...p }: BtnProps & { subjectId: string; questions?: number }) {
  const { pending, start } = useAction();
  return (
    <Button {...p} disabled={pending} onClick={() => start(() => createExamAction(subjectId, questions))}>
      {pending ? <Loader2 className="animate-spin" /> : null}
      {children}
    </Button>
  );
}

export function GenerateButton({ conceptId, subjectId, children, ...p }: BtnProps & { conceptId: string; subjectId: string }) {
  const { pending, start } = useAction();
  const router = useRouter();
  return (
    <Button
      {...p}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await generateConceptAction(conceptId, subjectId);
          toast.success(r.skipped ? "Ya tenía contenido" : `Lección ${r.lesson ? "creada" : "existente"}; ${r.items.verified} preguntas verificadas${r.items.quarantined ? `, ${r.items.quarantined} en cuarentena` : ""}`);
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : null}
      {pending ? "Generando (puede tardar un par de minutos)…" : children}
    </Button>
  );
}

export function QueueGenerationButton({ subjectId, children, ...p }: BtnProps & { subjectId: string }) {
  const { pending, start } = useAction();
  return (
    <Button {...p} disabled={pending} onClick={() => start(async () => void toast.success(`${await queueGenerationAction(subjectId)} conceptos en cola de generación`))}>
      {children}
    </Button>
  );
}

export function SkipButton({ subjectId, conceptId, skipped, ...p }: Omit<BtnProps, "children"> & { subjectId: string; conceptId: string; skipped: boolean }) {
  const { pending, start } = useAction();
  return (
    <Button {...p} disabled={pending} onClick={() => start(() => skipConceptAction(subjectId, conceptId, !skipped))}>
      {skipped ? "Dejar de saltar" : "Saltar este concepto"}
    </Button>
  );
}

export function GradeNowButton({ children, ...p }: BtnProps) {
  const { pending, start } = useAction();
  const router = useRouter();
  return (
    <Button
      {...p}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await gradePendingAction();
          toast.success(r.stopped ? `${r.graded} corregidas; el resto espera a que la IA esté disponible` : `${r.graded} corregidas`);
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : null}
      {children}
    </Button>
  );
}

export function RebuildButton({ subjectId, children, ...p }: BtnProps & { subjectId: string }) {
  const { pending, start } = useAction();
  return (
    <Button {...p} disabled={pending} onClick={() => start(async () => void toast.success(`Estado recalculado desde ${(await rebuildAction(subjectId)).attempts} respuestas`))}>
      {children}
    </Button>
  );
}
