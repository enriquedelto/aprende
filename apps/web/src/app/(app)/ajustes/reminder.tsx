"use client";
import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { toast } from "sonner";
import { optimizeNowAction, resetFsrsAction } from "@/actions/learn";
import { pushSubscribeAction, pushUnsubscribeAction, reminderAction } from "@/actions/sources";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { useSafeTransition } from "@/lib/use-safe-transition";

const DAYS = [
  [1, "L", "Lunes"],
  [2, "M", "Martes"],
  [3, "X", "Miércoles"],
  [4, "J", "Jueves"],
  [5, "V", "Viernes"],
  [6, "S", "Sábado"],
  [0, "D", "Domingo"],
] as const;

const keyBytes = (base64: string) => Uint8Array.from(atob(base64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64.length / 4) * 4, "=")), (ch) => ch.charCodeAt(0));

/** A reminder is the learner's own plan said back at the chosen time; it stays quiet if there is nothing to do. */
export function ReminderCard({ reminder, vapidKey }: { reminder: { time: string; weekdays: number[]; enabled: boolean } | null; vapidKey: string | null }) {
  const [pending, start] = useSafeTransition();
  const [time, setTime] = useState(reminder?.time ?? "19:00");
  const [weekdays, setWeekdays] = useState<number[]>(reminder?.weekdays ?? []);
  const [enabled, setEnabled] = useState(reminder?.enabled ?? false);
  const [subscribed, setSubscribed] = useState<boolean | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setSubscribed(null);
    void navigator.serviceWorker.getRegistration().then(async (reg) => setSubscribed(Boolean(await reg?.pushManager.getSubscription())));
  }, []);

  const save = (next: { time: string; weekdays: number[]; enabled: boolean }) => start(async () => (await reminderAction(next), void toast.success("Recordatorio guardado")));

  const subscribe = () =>
    start(async () => {
      if (!vapidKey) return void toast.error("El servidor no tiene claves de notificación configuradas (VAPID).");
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return void toast.error("Las notificaciones necesitan la aplicación instalada o abierta en producción.");
      if ((await Notification.requestPermission()) !== "granted") return void toast.error("Permiso de notificaciones denegado en el navegador.");
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) });
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await pushSubscribeAction(json, navigator.userAgent);
      setSubscribed(true);
      toast.success("Este dispositivo recibirá los avisos");
    });

  const unsubscribe = () =>
    start(async () => {
      const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (sub) {
        await pushUnsubscribeAction(sub.endpoint);
        await sub.unsubscribe();
      }
      setSubscribed(false);
    });

  return (
    <Card>
      <h2 className="mb-1 text-lg font-semibold">Recordatorio de estudio</h2>
      <p className="mb-3 text-sm text-ink-2">Un aviso al día, a la hora que elijas, y solo si hay algo que repasar y aún no has estudiado.</p>
      <div className="space-y-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Activado
        </label>
        <Field label="Hora">
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-32" />
        </Field>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-ink-2">Días (ninguno = todos)</legend>
          <div className="flex gap-1.5">
            {DAYS.map(([n, label, name]) => (
              <button key={n} type="button" aria-label={name} aria-pressed={weekdays.includes(n)} onClick={() => setWeekdays((w) => (w.includes(n) ? w.filter((x) => x !== n) : [...w, n]))} className={`flex size-9 items-center justify-center rounded-full border text-sm font-medium ${weekdays.includes(n) ? "border-accent bg-accent text-accent-ink" : "border-line bg-card"}`}>
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={pending} onClick={() => save({ time, weekdays, enabled })}>
            Guardar
          </Button>
          {subscribed === null ? (
            <span className="self-center text-sm text-ink-3">Este navegador no admite notificaciones.</span>
          ) : subscribed ? (
            <Button variant="ghost" size="sm" disabled={pending} onClick={unsubscribe}>
              <BellOff /> Dejar de avisar en este dispositivo
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled={pending} onClick={subscribe}>
              <Bell /> Avisar en este dispositivo
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

export function FsrsCard({ status }: { status: { reviews: number; needed: number; active: { createdAt: Date; reviewsUsed: number } | null } }) {
  const [pending, start] = useSafeTransition();
  const ready = status.reviews >= status.needed;
  return (
    <Card>
      <h2 className="mb-1 text-lg font-semibold">Ajuste de la memoria a ti</h2>
      <p className="text-sm text-ink-2">
        Los intervalos de repaso salen de un modelo de memoria con parámetros generales. Con suficiente historial se pueden ajustar a cómo olvidas tú.
        {status.active ? ` Ajustados el ${status.active.createdAt.toLocaleDateString("es-ES")} con ${status.active.reviewsUsed} repasos.` : " Ahora mismo se usan los generales."}
      </p>
      <p className="mt-2 text-sm">
        <span className="num font-semibold">{status.reviews}</span> repasos registrados de los <span className="num">{status.needed}</span> necesarios.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={pending || !ready} onClick={() => start(async () => (await optimizeNowAction(), void toast.success("Ajuste en cola: tardará unos minutos")))}>
          Ajustar ahora
        </Button>
        {status.active ? (
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => start(async () => (await resetFsrsAction(), void toast.success("Se vuelven a usar los parámetros generales")))}>
            Volver a los generales
          </Button>
        ) : null}
      </div>
      {!ready ? <p className="mt-2 text-xs text-ink-3">Con menos datos el ajuste sería ruido; también se intenta solo una vez al mes.</p> : null}
    </Card>
  );
}
