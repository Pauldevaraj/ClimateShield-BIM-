/**
 * Browser error reports (ticket 21): parsing for POST /api/v1/client-errors.
 *
 * The browser sends a short description of an uncaught error. Only a fixed set
 * of short fields is accepted, the page is reduced to its path (no query string
 * or fragment, which could hold personal data), and everything is scrubbed
 * again when logged (lib/server/log.ts). Pure: no database or network.
 */
import { MAX_FIELD_LENGTH, pathOf } from "@/lib/server/log";

/** Largest request body accepted, in bytes. A real report is a few hundred. */
export const MAX_CLIENT_ERROR_BYTES = 4096;

export const CLIENT_ERROR_KINDS = ["error", "unhandledrejection"] as const;
export type ClientErrorKind = (typeof CLIENT_ERROR_KINDS)[number];

export interface ClientErrorReport {
  kind: ClientErrorKind;
  message: string;
  /** Path of the page, e.g. "/". */
  page?: string;
  /** Path of the script file, e.g. "/_next/static/chunks/app/page-1234.js". */
  source?: string;
  line?: number;
  column?: number;
}

export type ParseResult =
  | { ok: true; report: ClientErrorReport }
  | { ok: false; fields: Record<string, string> };

function shortText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, MAX_FIELD_LENGTH) : undefined;
}

function position(value: unknown): number | undefined {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 10_000_000
    ? (value as number)
    : undefined;
}

/** Validates a parsed JSON body. Unknown fields are ignored, not logged. */
export function parseClientErrorReport(body: unknown): ParseResult {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, fields: { body: "Expected a JSON object." } };
  }
  const input = body as Record<string, unknown>;
  const fields: Record<string, string> = {};

  const kind = input.kind ?? "error";
  if (!(CLIENT_ERROR_KINDS as readonly unknown[]).includes(kind)) {
    fields.kind = `Must be one of: ${CLIENT_ERROR_KINDS.join(", ")}.`;
  }
  const message = shortText(input.message);
  if (!message) fields.message = "Required: a short error message.";

  if (Object.keys(fields).length > 0 || !message) return { ok: false, fields };

  return {
    ok: true,
    report: {
      kind: kind as ClientErrorKind,
      message,
      page: pathOf(shortText(input.page)),
      source: pathOf(shortText(input.source)),
      line: position(input.line),
      column: position(input.column),
    },
  };
}
