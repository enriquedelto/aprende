import type { AiProvider } from "@aprende/ai";
import { eq, fsrsParams, settings, type Database } from "@aprende/db";
import { createScheduler, DEFAULT_POLICY, type Policy, type Scheduler } from "@aprende/learning";

/** What every use case receives. `now` and `provider` are injectable so tests control time and AI. */
export interface Ctx {
  db: Database;
  now?: Date;
  provider?: AiProvider;
  signal?: AbortSignal;
}

export const nowOf = (c: Ctx) => c.now ?? new Date();

/** Errors whose message is meant for the learner. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

export interface Settings {
  "fsrs.desiredRetention": number;
  "session.dailyMinutes": number;
  "session.maxNew": number;
  "ai.dailyLimit": number;
  "ai.nightlyConcepts": number;
  "content.itemsPerObjective": number;
  "content.reservedShare": number;
  "app.language": string;
  "app.timezone": string;
}

export const SETTING_DEFAULTS: Settings = {
  "fsrs.desiredRetention": 0.9,
  "session.dailyMinutes": 20,
  "session.maxNew": 8,
  "ai.dailyLimit": 150,
  "ai.nightlyConcepts": 6,
  "content.itemsPerObjective": 6,
  "content.reservedShare": 0.25,
  "app.language": "es",
  "app.timezone": "Europe/Madrid",
};
export type SettingKey = keyof typeof SETTING_DEFAULTS;

export async function getSetting<K extends SettingKey>(db: Database, key: K): Promise<(typeof SETTING_DEFAULTS)[K]> {
  const [row] = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  return (row?.value ?? SETTING_DEFAULTS[key]) as (typeof SETTING_DEFAULTS)[K];
}

export async function getSettings(db: Database): Promise<{ [K in SettingKey]: (typeof SETTING_DEFAULTS)[K] }> {
  const rows = await db.select().from(settings);
  const out: Record<string, unknown> = { ...SETTING_DEFAULTS };
  for (const r of rows) if (r.key in SETTING_DEFAULTS) out[r.key] = r.value;
  return out as { [K in SettingKey]: (typeof SETTING_DEFAULTS)[K] };
}

export async function setSetting<K extends SettingKey>(db: Database, key: K, value: (typeof SETTING_DEFAULTS)[K]) {
  if (typeof value !== typeof SETTING_DEFAULTS[key]) throw new UserError(`Valor no válido para ${key}`);
  if (key === "fsrs.desiredRetention" && (Number(value) < 0.7 || Number(value) > 0.97)) throw new UserError("La retención objetivo debe estar entre 0,70 y 0,97");
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
  schedulerCache.clear();
}

const schedulerCache = new Map<string, Promise<Scheduler>>();

/** The scheduler for the current settings and the active trained parameters, if any. */
export async function getScheduler(db: Database): Promise<{ scheduler: Scheduler; paramsId: string | null }> {
  const desiredRetention = await getSetting(db, "fsrs.desiredRetention");
  const [params] = await db.select().from(fsrsParams).where(eq(fsrsParams.active, true)).limit(1);
  const cacheKey = `${desiredRetention}:${params?.id ?? "preset"}`;
  if (!schedulerCache.has(cacheKey)) schedulerCache.set(cacheKey, createScheduler({ desiredRetention, weights: params?.weights }));
  return { scheduler: await schedulerCache.get(cacheKey)!, paramsId: params?.id ?? null };
}

export const clearSchedulerCache = () => schedulerCache.clear();
export const policy = (): Policy => DEFAULT_POLICY;
