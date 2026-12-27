/** Browser side of push notifications: permission, subscription and storing it on the server. */
import { pushSubscribeAction } from "@/actions/sources";
import { UserError } from "@/lib/errors";

const keyBytes = (base64: string) => Uint8Array.from(atob(base64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64.length / 4) * 4, "=")), (ch) => ch.charCodeAt(0));

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Asks for permission and registers this device. Call it from a click: browsers ignore the request otherwise. */
export async function subscribeDevice(vapidKey: string | null) {
  if (!vapidKey) throw new UserError("El servidor no tiene claves de notificación configuradas (VAPID).");
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new UserError("Las notificaciones necesitan la aplicación instalada o abierta en producción.");
  if ((await Notification.requestPermission()) !== "granted") throw new UserError("Permiso de notificaciones denegado en el navegador.");
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) });
  await pushSubscribeAction(sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }, navigator.userAgent);
}
