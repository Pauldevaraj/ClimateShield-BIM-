/**
 * Security headers for every response (ticket 20, architecture §12.3).
 * Used by next.config.ts; kept here so tests can check them.
 *
 * The page is statically prerendered (§10.3), so a per-request CSP nonce is
 * not possible without making it dynamic. Next's inline bootstrap scripts
 * therefore need 'unsafe-inline' in script-src; everything else is locked to
 * this origin. The API's responses are JSON and get a CSP that allows nothing.
 */

export interface HeaderOptions {
  /** `next dev` needs eval for React's debugging features. */
  dev?: boolean;
  /** Vercel preview deployments inject the Vercel toolbar from vercel.live. */
  preview?: boolean;
}

export type Header = { key: string; value: string };

const VERCEL_LIVE = "https://vercel.live";

export function pageCsp({ dev = false, preview = false }: HeaderOptions = {}): string {
  const live = preview ? ` ${VERCEL_LIVE}` : "";
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}${live}`,
    `style-src 'self' 'unsafe-inline'${live}`,
    `img-src 'self' data: blob:${live}${preview ? " https://vercel.com" : ""}`,
    `font-src 'self'${live}${preview ? " https://assets.vercel.com" : ""}`,
    `connect-src 'self'${live}${preview ? " wss://ws-us3.pusher.com" : ""}${dev ? " ws:" : ""}`,
    `frame-src ${preview ? VERCEL_LIVE : "'none'"}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ];
  return directives.join("; ");
}

/** JSON only: nothing may load, run or frame it. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'";

export function commonHeaders(): Header[] {
  return [
    // Two years; Vercel serves HTTPS only. Not "preload": that needs the apex domain.
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
}

/** Next.js `headers()` entries: common headers everywhere, page CSP, then the API's own CSP. */
export function securityHeaders(options: HeaderOptions = {}) {
  return [
    { source: "/:path*", headers: [...commonHeaders(), { key: "Content-Security-Policy", value: pageCsp(options) }] },
    // Later entries win for the same header: the API gets the strict CSP.
    { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: API_CSP }] },
  ];
}
