"use client";
/**
 * Answers survive being offline: try the network, otherwise park the request in IndexedDB and
 * replay it when the connection returns. Each answer carries a clientId and its own timestamp,
 * so a replay is stored once and at the moment it was actually given.
 */
import { openDB, type IDBPDatabase } from "idb";

type Pending = { id: string; url: string; body: unknown; createdAt: number; tries: number };

let dbp: Promise<IDBPDatabase> | null = null;
const idb = () => (dbp ??= openDB("aprende", 1, { upgrade: (d) => d.createObjectStore("queue", { keyPath: "id" }) }));

export const newClientId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export async function pendingCount() {
  try {
    return await (await idb()).count("queue");
  } catch {
    return 0;
  }
}

/** POST with offline fallback. `queued` is true when the request was parked. */
export async function sendOrQueue<T = unknown>(url: string, body: unknown): Promise<{ queued: boolean; data?: T }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw Object.assign(new Error((await res.json().catch(() => ({})))?.error ?? `Error ${res.status}`), { http: true });
    return { queued: false, data: (await res.json()) as T };
  } catch (e) {
    if ((e as { http?: boolean }).http) throw e;
    await (await idb()).put("queue", { id: newClientId(), url, body, createdAt: Date.now(), tries: 0 } satisfies Pending);
    window.dispatchEvent(new Event("aprende-queue"));
    return { queued: true };
  }
}

let flushing = false;
export async function flushQueue() {
  if (flushing || (typeof navigator !== "undefined" && !navigator.onLine)) return 0;
  flushing = true;
  let sent = 0;
  try {
    const db = await idb();
    const items = (await db.getAll("queue")) as Pending[];
    for (const it of items.sort((a, b) => a.createdAt - b.createdAt)) {
      try {
        const res = await fetch(it.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(it.body) });
        if (res.ok || (res.status >= 400 && res.status < 500 && it.tries >= 3)) {
          await db.delete("queue", it.id);
          if (res.ok) sent++;
        } else await db.put("queue", { ...it, tries: it.tries + 1 });
      } catch {
        break; // still offline
      }
    }
  } finally {
    flushing = false;
  }
  window.dispatchEvent(new Event("aprende-queue"));
  return sent;
}
