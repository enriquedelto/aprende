"use client";
import { useEffect } from "react";
import { toast } from "sonner";
import { flushQueue } from "@/lib/offline-queue";

/** Registers /sw.js and sends answers parked offline when connectivity returns. */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  useEffect(() => {
    const flush = async () => {
      const sent = await flushQueue();
      if (sent) toast.success(sent === 1 ? "Enviada 1 respuesta guardada sin conexión" : `Enviadas ${sent} respuestas guardadas sin conexión`);
    };
    window.addEventListener("online", flush);
    void flush();
    return () => {
      window.removeEventListener("online", flush);
    };
  }, []);
  return null;
}
