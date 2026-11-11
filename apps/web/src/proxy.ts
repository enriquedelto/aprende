import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Optimistic redirect only (cookie presence). Real authorization happens in `requireUser`,
 * which every page, server action and route handler calls.
 */
const PUBLIC = [/^\/login/, /^\/registro/, /^\/api\/auth/, /^\/api\/health/, /^\/api\/mcp/, /^\/offline/];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (!PUBLIC.some((r) => r.test(pathname)) && !getSessionCookie(req)) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    // Behind Docker the request URL carries the internal host: build the redirect on the public one.
    const url = new URL("/login", process.env.BETTER_AUTH_URL ?? req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|sw.js|robots.txt).*)"],
};
