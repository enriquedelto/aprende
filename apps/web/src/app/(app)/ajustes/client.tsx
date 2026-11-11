"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LogOut } from "lucide-react";
import { toast } from "sonner";
import { archiveSubjectAction, deleteSubjectAction, setSettingAction } from "@/actions/learn";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { submitForm } from "@/lib/forms";
import { useSafeTransition } from "@/lib/use-safe-transition";

interface Settings {
  "fsrs.desiredRetention": number;
  "session.dailyMinutes": number;
  "session.maxNew": number;
  "ai.dailyLimit": number;
  "ai.nightlyConcepts": number;
  "content.itemsPerObjective": number;
}

export function SettingsForm({ settings }: { settings: Settings }) {
  const [pending, start] = useSafeTransition();
  const save = (fd: FormData) =>
    start(async () => {
      const num = (k: string) => Number(String(fd.get(k)).replace(",", "."));
      await setSettingAction("fsrs.desiredRetention", num("retention") / 100);
      await setSettingAction("session.dailyMinutes", num("minutes"));
      await setSettingAction("session.maxNew", num("maxNew"));
      await setSettingAction("ai.dailyLimit", num("aiLimit"));
      await setSettingAction("ai.nightlyConcepts", num("nightly"));
      await setSettingAction("content.itemsPerObjective", num("perObjective"));
      toast.success("Ajustes guardados");
    });
  return (
    <form className="space-y-4" onSubmit={submitForm(save)}>
      <Field label="Retención objetivo (%)" hint="Probabilidad de recordar en el momento del repaso. Más alta = repasos más frecuentes. Entre 70 y 97; lo habitual es 90.">
        <Input name="retention" type="number" min={70} max={97} step={1} defaultValue={Math.round(settings["fsrs.desiredRetention"] * 100)} required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Minutos por sesión" hint="Valor por defecto para materias nuevas.">
          <Input name="minutes" type="number" min={5} max={240} defaultValue={settings["session.dailyMinutes"]} required />
        </Field>
        <Field label="Objetivos nuevos al día">
          <Input name="maxNew" type="number" min={0} max={50} defaultValue={settings["session.maxNew"]} required />
        </Field>
        <Field label="Peticiones de IA al día" hint="Tope para no agotar la suscripción.">
          <Input name="aiLimit" type="number" min={0} max={2000} defaultValue={settings["ai.dailyLimit"]} required />
        </Field>
        <Field label="Conceptos a preparar cada noche">
          <Input name="nightly" type="number" min={0} max={50} defaultValue={settings["ai.nightlyConcepts"]} required />
        </Field>
        <Field label="Preguntas por objetivo" hint="Más variantes = menos repetición del mismo enunciado.">
          <Input name="perObjective" type="number" min={3} max={12} defaultValue={settings["content.itemsPerObjective"]} required />
        </Field>
        <Field label="Tema">
          <ThemeSelect />
        </Field>
      </div>
      <Button type="submit" disabled={pending}>
        Guardar
      </Button>
    </form>
  );
}

function ThemeSelect() {
  const [theme, setTheme] = useState("system");
  useEffect(() => setTheme(localStorage.getItem("theme") ?? "system"), []);
  return (
    <Select
      aria-label="Tema"
      value={theme}
      onChange={(e) => {
        const t = e.target.value;
        setTheme(t);
        localStorage.setItem("theme", t);
        document.documentElement.classList.toggle("dark", t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches));
      }}
    >
      <option value="system">Como el sistema</option>
      <option value="light">Claro</option>
      <option value="dark">Oscuro</option>
    </Select>
  );
}

export function AccountCard({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const [pending, start] = useSafeTransition();
  return (
    <Card>
      <h2 className="mb-1 text-lg font-semibold">Cuenta</h2>
      <p className="text-sm text-ink-2">
        {name} · {email}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await authClient.passkey.addPasskey();
              if (r?.error) toast.error("No se pudo crear la llave de acceso");
              else toast.success("Llave de acceso añadida");
            })
          }
        >
          <KeyRound /> Añadir llave de acceso
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await authClient.signOut();
              router.replace("/login");
            })
          }
        >
          <LogOut /> Salir
        </Button>
      </div>
    </Card>
  );
}

export function SubjectAdmin({ subjects }: { subjects: { id: string; title: string; status: string }[] }) {
  const [pending, start] = useSafeTransition();
  if (!subjects.length) return <p className="text-sm text-ink-2">Todavía no hay materias.</p>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-card">
      {subjects.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <span>
            {s.title} {s.status === "archived" ? <span className="text-sm text-ink-3">(archivada)</span> : null}
          </span>
          <span className="flex gap-1">
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => start(() => archiveSubjectAction(s.id, s.status !== "archived"))}>
              {s.status === "archived" ? "Reactivar" : "Archivar"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-danger"
              disabled={pending}
              onClick={() => {
                if (window.confirm(`¿Borrar «${s.title}» con todo su contenido e historial? No se puede deshacer.`)) start(() => deleteSubjectAction(s.id));
              }}
            >
              Borrar
            </Button>
          </span>
        </li>
      ))}
    </ul>
  );
}
