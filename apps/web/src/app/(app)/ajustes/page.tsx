import Link from "next/link";
import { budgetStatus } from "@aprende/ai";
import { aiUsageSummary, fsrsStatus, getReminder, getSettings, listSubjects, recentJobs } from "@aprende/core";
import { PageHeader, Section } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { readCtx, requireUser } from "@/lib/session";
import { AccountCard, SettingsForm, SubjectAdmin } from "./client";
import { FsrsCard, ReminderCard } from "./reminder";

export const metadata = { title: "Ajustes" };

export default async function SettingsPage() {
  const user = await requireUser();
  const c = await readCtx();
  const [settings, budget, usage, jobs, subjects, reminder, fsrs] = await Promise.all([getSettings(c.db), budgetStatus(c.db), aiUsageSummary(c.db), recentJobs(c.db), listSubjects(c.db), getReminder(c.db), fsrsStatus(c.db)]);
  const backend = process.env.AI_BACKEND ?? "subscription";
  const byDay = new Map<string, { ok: number; failed: number }>();
  for (const u of usage) {
    const d = byDay.get(u.day) ?? { ok: 0, failed: 0 };
    if (u.ok === "ok") d.ok += u.n;
    else d.failed += u.n;
    byDay.set(u.day, d);
  }

  return (
    <>
      <PageHeader title="Ajustes" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-lg font-semibold">Cómo se estudia</h2>
          <SettingsForm settings={settings} />
        </Card>
        <div className="space-y-4">
          <Card>
            <h2 className="mb-1 text-lg font-semibold">Inteligencia artificial</h2>
            <p className="text-sm text-ink-2">
              Origen: <strong>{backend === "subscription" ? "tu suscripción de Claude" : backend === "api" ? "clave de API" : "simulada (sin IA real)"}</strong>. Hoy: <span className="num">{budget.usedToday}</span> de <span className="num">{budget.limit}</span> peticiones.
            </p>
            {backend === "subscription" ? <p className="mt-1 text-sm text-ink-2">El límite se comparte con Claude Code. Por eso el contenido se genera de madrugada y se guarda: estudiar no gasta peticiones salvo el tutor y las respuestas abiertas.</p> : null}
            {byDay.size ? (
              <table className="mt-3 w-full text-sm">
                <thead>
                  <tr className="text-left text-ink-2">
                    <th className="py-1 font-medium">Día</th>
                    <th className="py-1 text-right font-medium">Peticiones</th>
                    <th className="py-1 text-right font-medium">Fallidas</th>
                  </tr>
                </thead>
                <tbody>
                  {[...byDay.entries()].slice(0, 7).map(([day, v]) => (
                    <tr key={day} className="border-t border-line">
                      <td className="py-1">{day}</td>
                      <td className="num py-1 text-right">{v.ok}</td>
                      <td className="num py-1 text-right">{v.failed || ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </Card>
          <Card>
            <h2 className="mb-2 text-lg font-semibold">Por qué funciona así</h2>
            <p className="text-sm text-ink-2">Cada función de la aplicación enlaza a los estudios que la respaldan, o dice abiertamente que no los tiene.</p>
            <Button asChild variant="soft" size="sm" className="mt-2">
              <Link href="/ajustes/evidencia">Ver la evidencia</Link>
            </Button>
          </Card>
          <Card>
            <h2 className="mb-2 text-lg font-semibold">Tus datos</h2>
            <p className="text-sm text-ink-2">Todo vive en tu servidor. Puedes llevarte una copia completa en JSON o tus tarjetas en un formato que Anki importa.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <a href="/api/export" download>
                  Exportar todo (JSON)
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/ajustes/importar">Importar de Anki</Link>
              </Button>
            </div>
          </Card>
          <ReminderCard reminder={reminder ? { time: reminder.time, weekdays: reminder.weekdays, enabled: reminder.enabled } : null} vapidKey={process.env.VAPID_PUBLIC_KEY ?? null} />
          <FsrsCard status={fsrs} />
          <AccountCard name={user.name} email={user.email} />
        </div>
      </div>

      <Section title="Materias" className="mt-8">
        <SubjectAdmin subjects={subjects.map((s) => ({ id: s.id, title: s.title, status: s.status }))} />
      </Section>

      {jobs.length ? (
        <Section title="Tareas en segundo plano" className="mt-8">
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-card text-sm">
            {jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <span className="font-mono text-xs">{j.job}</span>
                <span className="text-ink-2">
                  {j.status === "ok" ? "hecha" : j.status === "deferred" ? "aplazada (límite de IA)" : "error"} · {j.startedAt.toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
