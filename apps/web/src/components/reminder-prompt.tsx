"use client";
/** Offers the study reminder on the home screen until it is on or turned down on this device (E20). */
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { reminderAction } from "@/actions/sources";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { pushSupported, subscribeDevice } from "@/lib/push";
import { useSafeTransition } from "@/lib/use-safe-transition";

const DISMISSED = "aprende:avisos-descartados:v1";

export function ReminderPrompt({ time: initial, weekdays, vapidKey }: { time: string; weekdays: number[]; vapidKey: string }) {
  const [pending, start] = useSafeTransition();
  const [time, setTime] = useState(initial);
  const [visible, setVisible] = useState(false);

  // Support and the earlier "not now" are only known in the browser.
  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISSED) != null;
    } catch {
      /* storage blocked: offer it anyway */
    }
    setVisible(pushSupported() && !dismissed);
  }, []);

  if (!visible) return null;

  const enable = () =>
    start(async () => {
      await subscribeDevice(vapidKey);
      await reminderAction({ time, weekdays, enabled: true });
      setVisible(false);
      toast.success(`Avisos activados a las ${time}. Se cambian en Ajustes.`);
    });

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED, "1");
    } catch {
      /* storage blocked: it will be offered again */
    }
    setVisible(false);
  };

  return (
    <Card className="mb-6">
      <h2 className="text-lg font-semibold">¿Te aviso cuando toque estudiar?</h2>
      <p className="mb-3 mt-0.5 text-sm text-ink-2">Un aviso al día en este dispositivo, solo si hay algo pendiente y aún no has estudiado.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="time" aria-label="Hora del aviso" required value={time} onChange={(e) => setTime(e.target.value)} className="w-40" />
        <Button size="sm" disabled={pending || !time} onClick={enable}>
          <Bell /> Activar avisos
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={dismiss}>
          Ahora no
        </Button>
      </div>
    </Card>
  );
}
