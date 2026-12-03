"use client";

import { useEffect } from "react";

/** At most this many reports per page load, so a loop of errors cannot flood the logs. */
const MAX_REPORTS = 5;
const ENDPOINT = "/api/v1/client-errors";

function pathOnly(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url, window.location.origin).pathname;
  } catch {
    return undefined;
  }
}

/**
 * Sends uncaught browser errors to POST /api/v1/client-errors, where they are
 * logged in Vercel's runtime logs (ticket 21). Sends only the message, the
 * script path and position and the page path: no query string, inputs or
 * user details. Fails silently (for example offline): reporting must never
 * break the page. Renders nothing.
 */
export function ErrorReporter() {
  useEffect(() => {
    let sent = 0;
    const seen = new Set<string>();

    function report(body: Record<string, unknown>) {
      const key = String(body.message);
      if (sent >= MAX_REPORTS || seen.has(key)) return;
      sent++;
      seen.add(key);
      fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, page: window.location.pathname }),
        keepalive: true,
      }).catch(() => {});
    }

    function onError(event: ErrorEvent) {
      report({
        kind: "error",
        message: String(event.message || event.error?.message || "Unknown error").slice(0, 500),
        source: pathOnly(event.filename),
        line: event.lineno || undefined,
        column: event.colno || undefined,
      });
    }

    function onRejection(event: PromiseRejectionEvent) {
      const reason = event.reason;
      report({
        kind: "unhandledrejection",
        message: String(reason instanceof Error ? reason.message : reason ?? "Unhandled rejection").slice(0, 500),
      });
    }

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
