import { answer, UserError } from "@aprende/core";
import { z } from "zod";
import { db } from "@/lib/db";
import { getApiUser } from "@/lib/session";

const Body = z.object({
  sessionItemId: z.uuid(),
  response: z.unknown(),
  confidence: z.number().min(0).max(1).nullable().optional(),
  hintsUsed: z.number().int().min(0).max(10).optional(),
  solutionRevealed: z.boolean().optional(),
  latencyMs: z.number().int().min(0).max(3_600_000).nullable().optional(),
  clientId: z.string().min(8).max(80),
  /** When the answer was given; matters for answers replayed after being offline. */
  at: z.iso.datetime().optional(),
});

/** A plain route (not a server action) so the client can queue it while offline and replay it later. */
export async function POST(req: Request) {
  if (!(await getApiUser(req))) return Response.json({ error: "No autenticado" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Respuesta con formato inválido" }, { status: 400 });
  const { at, ...input } = parsed.data;
  // A replayed answer keeps its own time, but never one in the future or absurdly old.
  const given = at ? new Date(at) : undefined;
  const usable = given && given.getTime() <= Date.now() && Date.now() - given.getTime() < 14 * 86_400_000 ? given : undefined;
  try {
    const fb = await answer({ db: db() }, { ...input, at: usable });
    return Response.json(fb);
  } catch (e) {
    if (e instanceof UserError || (e as Error)?.name === "ItemError") return Response.json({ error: (e as Error).message }, { status: 400 });
    throw e;
  }
}
