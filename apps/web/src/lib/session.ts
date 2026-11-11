import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getProvider } from "@aprende/ai";
import type { Ctx } from "@aprende/core";
import { auth } from "./auth";
import { db } from "./db";

export type CurrentUser = { id: string; name: string; email: string };

/** Session user; redirects to /login when there is none. */
export async function requireUser(): Promise<CurrentUser> {
  // Reading the headers first marks the page as dynamic, so the build never opens the database.
  const h = await headers();
  const s = await auth().api.getSession({ headers: h });
  if (!s) redirect("/login");
  return { id: s.user.id, name: s.user.name, email: s.user.email };
}

/** For route handlers: null instead of a redirect. */
export async function getApiUser(req?: Request): Promise<CurrentUser | null> {
  const s = await auth().api.getSession({ headers: req?.headers ?? (await headers()) });
  return s ? { id: s.user.id, name: s.user.name, email: s.user.email } : null;
}

/** Use-case context for pages that only read. */
export async function readCtx(): Promise<Ctx> {
  await requireUser();
  return { db: db() };
}

/** Use-case context for actions that may call the model. */
export async function aiCtx(): Promise<Ctx> {
  await requireUser();
  return { db: db(), provider: getProvider() };
}
