/// <reference lib="webworker" />
/**
 * Aprende service worker (bundled to public/sw.js by scripts/build-sw.mjs).
 * - Static assets: cache-first; pages: network-first with /offline fallback.
 * - Answers given offline live in IndexedDB on the client (lib/offline-queue.ts), not here.
 * - Push notifications for study reminders.
 */
import { CacheFirst, ExpirationPlugin, NetworkFirst, Serwist, StaleWhileRevalidate } from "serwist";

declare const self: ServiceWorkerGlobalScope;
declare const __SW_VERSION__: string;

const serwist = new Serwist({
  precacheEntries: [
    { url: "/offline", revision: __SW_VERSION__ },
    { url: "/icons/icon.svg", revision: __SW_VERSION__ },
  ],
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/_next/static/"),
      handler: new CacheFirst({ cacheName: "static", plugins: [new ExpirationPlugin({ maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 60 })] }),
    },
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/icons/"),
      handler: new StaleWhileRevalidate({ cacheName: "images" }),
    },
    {
      matcher: ({ request, sameOrigin }) => sameOrigin && request.mode === "navigate",
      handler: new NetworkFirst({ cacheName: "pages", networkTimeoutSeconds: 5, plugins: [new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 7 })] }),
    },
  ],
  fallbacks: { entries: [{ url: "/offline", matcher: ({ request }) => request.destination === "document" }] },
});

serwist.addEventListeners();

type PushPayload = { title: string; body?: string; url?: string; tag?: string };

self.addEventListener("push", (event) => {
  let data: PushPayload = { title: "Aprende" };
  try {
    data = event.data?.json() as PushPayload;
  } catch {
    data = { title: "Aprende", body: event.data?.text() };
  }
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, tag: data.tag, icon: "/icons/icon-192.png", data: { url: data.url ?? "/" } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string } | undefined)?.url ?? "/";
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = all.find((c) => "focus" in c);
      if (open) {
        await (open as WindowClient).navigate(url).catch(() => undefined);
        return (open as WindowClient).focus();
      }
      return self.clients.openWindow(url);
    })(),
  );
});
