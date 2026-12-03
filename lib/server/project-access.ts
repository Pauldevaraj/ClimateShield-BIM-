/**
 * Project ids and edit tokens for anonymous saves (D14, ticket 20).
 *
 * Server-only. The saving endpoints (ticket 07) use these so that:
 *
 *   - project ids are random UUIDs (the database default, `gen_random_uuid()`);
 *     a malformed id is answered exactly like an unknown one (404), so the
 *     API never says whether an id "looks" valid;
 *   - an anonymous save returns a secret edit token to its creator once; only
 *     its SHA-256 hash is stored (`projects.edit_token_hash`);
 *   - reading a project needs only its id (read-only by link); changing or
 *     deleting it needs `Authorization: Bearer <edit token>`, checked in
 *     constant time. A missing and a wrong token get the same 403.
 *
 * There is no endpoint that lists anonymous projects (a test enforces it).
 *
 * Accounts (ticket 13): a project with an owner can be seen, changed and
 * deleted only by that signed-in user. Anyone else gets the same 404 as an
 * unknown id (architecture decision, 3 December 2026), so the API never says
 * whether someone else's project exists.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { apiError } from "@/lib/server/api-response";
import type { Checked } from "@/lib/server/json-body";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** 32 random bytes, base64url: 43 characters, 256 bits. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const PROJECT_NOT_FOUND_MESSAGE = "No such project.";
export const EDIT_FORBIDDEN_MESSAGE = "This project can only be changed with its edit token.";

/** The id from the URL, lower-cased; 404 (same as an unknown project) if it is not a UUID. */
export function parseProjectId(raw: string): Checked<string> {
  if (!UUID_PATTERN.test(raw)) return { ok: false, response: apiError(404, "not_found", PROJECT_NOT_FOUND_MESSAGE) };
  return { ok: true, value: raw.toLowerCase() };
}

/** The stored form of an edit token: `sha256:<hex>`. */
export function hashEditToken(token: string): string {
  return `sha256:${createHash("sha256").update(token, "utf8").digest("hex")}`;
}

/** A new edit token for an anonymous save. Return `token` to the creator once; store only `hash`. */
export function createEditToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashEditToken(token) };
}

/** The bearer token from the Authorization header, or null. */
export function readEditToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  const match = header?.match(/^Bearer\s+(\S+)\s*$/i);
  return match && TOKEN_PATTERN.test(match[1]) ? match[1] : null;
}

/** True only if `token` is the one whose hash is stored. Constant time in the token's value. */
export function editTokenMatches(token: string | null, storedHash: string | null): boolean {
  if (token === null || storedHash === null) return false;
  const expected = Buffer.from(storedHash, "utf8");
  const actual = Buffer.from(hashEditToken(token), "utf8");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/**
 * Before any change to a saved project: 403 unless the request carries the
 * project's edit token. A project with no token hash (owned by an account,
 * #15) cannot be changed with a token at all.
 */
export function requireEditToken(request: Request, project: { editTokenHash: string | null }): Checked<void> {
  if (editTokenMatches(readEditToken(request), project.editTokenHash)) return { ok: true, value: undefined };
  return { ok: false, response: apiError(403, "forbidden", EDIT_FORBIDDEN_MESSAGE) };
}

/** Who owns a project, if anyone. */
interface Ownable {
  ownerId: string | null;
  editTokenHash: string | null;
}

/** Owned projects are visible to their owner only; anonymous ones to anyone with the link. */
export function canView(project: Ownable, viewerId: string | null): boolean {
  return project.ownerId === null || project.ownerId === viewerId;
}

/**
 * Before changing or deleting a project. Owned: only its owner, anyone else
 * 404. Anonymous: the edit token, else 403 (as before accounts).
 */
export function requireChangeRight(request: Request, project: Ownable, viewerId: string | null): Checked<void> {
  if (project.ownerId !== null) {
    return project.ownerId === viewerId
      ? { ok: true, value: undefined }
      : { ok: false, response: apiError(404, "not_found", PROJECT_NOT_FOUND_MESSAGE) };
  }
  return requireEditToken(request, project);
}

export const SIGN_IN_REQUIRED_MESSAGE = "Sign in to save projects.";

/** 401 for an action that needs a signed-in user. */
export function signInRequired(message: string = SIGN_IN_REQUIRED_MESSAGE): Response {
  return apiError(401, "unauthorized", message);
}
