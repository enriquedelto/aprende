import { exportAll } from "@aprende/core";
import { db } from "@/lib/db";
import { getApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The whole library as one JSON file: content, the evidence log and settings. */
export async function GET(req: Request) {
  if (!(await getApiUser(req))) return Response.json({ error: "No autenticado" }, { status: 401 });
  const body = JSON.stringify(await exportAll(db()));
  return new Response(body, { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="aprende-${new Date().toISOString().slice(0, 10)}.json"`, "cache-control": "no-store" } });
}
