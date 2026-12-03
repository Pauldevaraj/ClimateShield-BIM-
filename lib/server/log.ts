/**
 * Structured server logs (ticket 21).
 *
 * One JSON object per line on stdout/stderr, which Vercel's runtime logs show
 * and search as-is. Every line from an API request carries its `requestId`
 * (also returned to the browser as `X-Request-Id`), so a user's report or a
 * failed check can be matched to the log line.
 *
 * Personal data stays out: callers log only fields they choose, never request
 * bodies, query strings, headers or IP addresses, and every string passes
 * through `scrub`, which removes connection strings, e-mail addresses, IP
 * addresses, bearer tokens and secret-looking query parameters as a backstop.
 *
 * Server-only. No database or network calls: logging must never fail a request.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export type LogLevel = "info" | "warn" | "error";

export type LogValue = string | number | boolean | null | undefined;
export type LogFields = Record<string, LogValue>;

/** Longest string kept in a log field; the rest is cut. */
export const MAX_FIELD_LENGTH = 500;

const SCRUBBERS: ReadonlyArray<readonly [RegExp, string]> = [
  [/postgres(ql)?:\/\/\S+/gi, "<connection string>"],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer <redacted>"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<email>"],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "<ip>"],
  // IPv6, full (8 groups) or compressed with "::" (e.g. 2001:db8::1). Not times like 05:28:41.
  [/\b(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}\b/gi, "<ip>"],
  [/\b(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,5})?(?![0-9a-z:])/gi, "<ip>"],
  [/([?&](?:token|secret|password|key|code|auth)[^=&]*=)[^&\s]*/gi, "$1<redacted>"],
];

/** Removes anything that looks like personal data or a secret, and caps the length. */
export function scrub(text: string): string {
  let out = text;
  for (const [pattern, replacement] of SCRUBBERS) out = out.replace(pattern, replacement);
  return out.length > MAX_FIELD_LENGTH ? `${out.slice(0, MAX_FIELD_LENGTH)}…` : out;
}

/**
 * An error as log fields: its name, the first line of its message and of up to
 * two causes, and the top of its stack (code locations only). Scrubbed.
 */
export function describeError(error: unknown): LogFields {
  if (!(error instanceof Error)) return { error: scrub(String(error)) };
  const messages: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current instanceof Error && depth < 3; depth++) {
    messages.push(current.message.split("\n")[0]);
    current = current.cause;
  }
  const stack = (error.stack ?? "")
    .split("\n")
    .filter((line) => line.trim().startsWith("at "))
    .slice(0, 5)
    .map((line) => line.trim())
    .join(" | ");
  return {
    errorName: error.name,
    error: scrub(messages.join(" <- ") || "unknown error"),
    stack: stack ? scrub(stack) : undefined,
  };
}

/** The JSON line `log` writes. Exported for tests. */
export function formatLogLine(level: LogLevel, msg: string, fields: LogFields = {}, now = new Date()): string {
  const entry: Record<string, string | number | boolean | null> = {
    level,
    msg: scrub(msg),
    time: now.toISOString(),
  };
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || key in entry) continue;
    // requestId is already restricted to safe characters by requestIdFor.
    entry[key] = typeof value === "string" && key !== "requestId" ? scrub(value) : value;
  }
  return JSON.stringify(entry);
}

const requestContext = new AsyncLocalStorage<{ requestId: string }>();

/** Runs `fn` so that every `log()` line written inside it carries `requestId`. */
export function runWithRequestId<T>(requestId: string, fn: () => T): T {
  return requestContext.run({ requestId }, fn);
}

/** The id of the API request being handled, if any. */
export function currentRequestId(): string | undefined {
  return requestContext.getStore()?.requestId;
}

/**
 * Writes one structured log line. Inside an API request the request id is
 * added automatically. Errors go to stderr so Vercel marks them as errors.
 */
export function log(level: LogLevel, msg: string, fields?: LogFields): void {
  const line = formatLogLine(level, msg, { requestId: currentRequestId(), ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

/**
 * The request id for a request: the id Vercel's runtime logs show for it (the
 * last part of `x-vercel-id`, e.g. "kk552-1796276139334-bff90acf088b"), so it can
 * be pasted straight into the Logs search. Otherwise a new UUID. Only
 * characters safe for a header and a log are kept.
 */
export function requestIdFor(request?: Pick<Request, "headers"> | null): string {
  const fromVercel = request?.headers?.get("x-vercel-id")?.trim().split("::").pop();
  if (fromVercel && /^[A-Za-z0-9._-]{1,128}$/.test(fromVercel)) return fromVercel;
  return crypto.randomUUID();
}

/** The path of a request URL without its query string or fragment (which may hold personal data). */
export function pathOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url, "http://localhost").pathname.slice(0, 200);
  } catch {
    return undefined;
  }
}
