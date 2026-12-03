/**
 * Same-origin guard for the API (ticket 20, architecture §12.3). Next.js 16 calls this file the proxy (formerly middleware.ts).
 *
 * The API serves only this app's own page: no CORS headers are ever sent, so
 * other sites cannot read API responses. This also stops other sites from
 * *sending* state-changing requests from a visitor's browser (CSRF-style),
 * which CORS alone does not: a POST, PUT, PATCH or DELETE whose browser
 * headers say it came from another origin gets 403 before any route runs.
 *
 * Requests without those headers (curl, server-to-server) are not browser
 * requests and pass; rate limits (Vercel Firewall) and the edit token cover
 * them. Runs only on /api/*, so the statically prerendered page is unaffected.
 */
import { NextResponse, type NextRequest } from "next/server";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function isCrossOriginWrite(request: Request, ownOrigin: string): boolean {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return false;
  const fetchSite = request.headers.get("sec-fetch-site");
  // "none": typed into the address bar or a bookmark, never a cross-site request.
  if (fetchSite !== null && fetchSite !== "same-origin" && fetchSite !== "none") return true;
  const origin = request.headers.get("origin");
  return origin !== null && origin !== ownOrigin;
}

export function proxy(request: NextRequest) {
  if (isCrossOriginWrite(request, request.nextUrl.origin)) {
    return NextResponse.json(
      { error: { code: "forbidden", message: "Cross-origin requests are not allowed." } },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.next();
}

export const config = { matcher: "/api/:path*" };
