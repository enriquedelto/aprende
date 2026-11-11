"use client";
import { toast } from "sonner";
import { updatePlanAction } from "@/actions/learn";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { submitForm } from "@/lib/forms";
import { useSafeTransition } from "@/lib/use-safe-transition";

const DAYS = [
  [1, "L"],
  [2, "M"],
  [3, "X"],
  [4, "J"],
  [5, "V"],
  [6, "S"],
  [0, "D"],
] as const;
const DAY_NAME: Record<number, string> = { 0: "Domingo", 1: "Lunes", 2: "Martes", 3: "Miércoles", 4: "Jueves", 5: "Viernes", 6: "Sábado" };

export function PlanForm({ subjectId, plan }: { subjectId: string; plan: { dailyMinutes: number; maxNewPerDay: number; deadline: string; weekdays: number[]; whenWhere: string } }) {
  const [pending, start] = useSafeTransition();
  return (
    <form className="space-y-4" onSubmit={submitForm((fd) => start(async () => (await updatePlanAction(subjectId, fd), void toast.success("Plan guardado"))))}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Minutos por día">
          <Input name="dailyMinutes" type="number" min={5} max={240} defaultValue={plan.dailyMinutes} required />
        </Field>
        <Field label="Máximo de objetivos nuevos al día">
          <Input name="maxNewPerDay" type="number" min={0} max={50} defaultValue={plan.maxNewPerDay} required />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-ink-2">Días de estudio (ninguno marcado = todos)</legend>
        <div className="flex gap-1.5">
          {DAYS.map(([n, label]) => (
            <label key={n} className="cursor-pointer">
              <input type="checkbox" name="weekday" value={n} defaultChecked={plan.weekdays.includes(n)} className="peer sr-only" aria-label={DAY_NAME[n]} />
              <span className="flex size-10 items-center justify-center rounded-full border border-line bg-card text-sm font-medium peer-checked:border-accent peer-checked:bg-accent peer-checked:text-accent-ink peer-focus-visible:ring-2 peer-focus-visible:ring-accent">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Fecha límite" hint="Opcional. Reparte lo que falta hasta entonces.">
        <Input name="deadline" type="date" defaultValue={plan.deadline} />
      </Field>
      <Field label="Cuándo y dónde vas a estudiar" hint="Decidirlo de antemano («después de desayunar, en el escritorio») hace más probable que ocurra.">
        <Input name="whenWhere" defaultValue={plan.whenWhere} maxLength={200} />
      </Field>
      <Button type="submit" disabled={pending}>
        Guardar plan
      </Button>
    </form>
  );
}
