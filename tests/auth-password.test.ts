// The 12-character password rule (ticket 13): the forms' check and the auth
// proxy's check, which holds for requests that don't come from the forms.
import { describe, expect, it } from "vitest";
import { passwordProblem } from "@/lib/auth/password";
import { checkPassword } from "@/lib/auth/password-guard";

const post = (body: unknown) =>
  new Request("http://localhost/api/auth/x", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("passwordProblem", () => {
  it.each([
    ["11 characters", "a".repeat(11), "Use at least 12 characters."],
    ["12 characters", "a".repeat(12), null],
    ["129 characters", "a".repeat(129), "Use at most 128 characters."],
    ["12 emoji (counted as characters, not bytes)", "🌧".repeat(12), null],
  ])("%s", (_n, pw, expected) => {
    expect(passwordProblem(pw)).toBe(expected);
  });
});

describe("checkPassword (auth proxy)", () => {
  it.each([
    [["sign-up", "email"], "password"],
    [["reset-password"], "newPassword"],
    [["change-password"], "newPassword"],
  ])("refuses a short password on %j with 422", async (path, field) => {
    const res = await checkPassword(post({ email: "a@b.c", [field]: "short" }), path);
    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(422);
    expect(((await (res as Response).json()) as { error: { fields: object } }).error.fields).toHaveProperty("password");
  });

  it("refuses a body without the password with 422", async () => {
    expect(((await checkPassword(post({ email: "a@b.c" }), ["sign-up", "email"])) as Response).status).toBe(422);
  });

  it("reads the body like every other endpoint: 400 for non-JSON or a non-object, 415 for another type", async () => {
    expect(((await checkPassword(post("not json"), ["sign-up", "email"])) as Response).status).toBe(400);
    expect(((await checkPassword(post([1]), ["sign-up", "email"])) as Response).status).toBe(400);
    const form = new Request("http://localhost/api/auth/x", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=a+long+enough+phrase",
    });
    expect(((await checkPassword(form, ["sign-up", "email"])) as Response).status).toBe(415);
  });

  it("forwards a long-enough password with the same body", async () => {
    const body = { name: "A", email: "a@b.c", password: "a long enough phrase" };
    const res = await checkPassword(post(body), ["sign-up", "email"]);
    expect(res).toBeInstanceOf(Request);
    expect(await (res as Request).json()).toEqual(body);
  });

  it("matches the path whatever its case, and refuses an oversized body", async () => {
    expect(((await checkPassword(post({ password: "short" }), ["Sign-Up", "Email"])) as Response).status).toBe(422);
    const huge = post({ password: "a long enough phrase", padding: "x".repeat(20_000) });
    expect(((await checkPassword(huge, ["sign-up", "email"])) as Response).status).toBe(413);
  });

  it("refuses an oversized body sent without Content-Length (streamed)", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ password: "a long enough phrase", padding: "x".repeat(20_000) }));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
    const req = new Request("http://localhost/api/auth/x", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect(((await checkPassword(req, ["sign-up", "email"])) as Response).status).toBe(413);
  });

  it("leaves other routes untouched (sign-in is checked by Neon Auth)", async () => {
    const req = post({ email: "a@b.c", password: "x" });
    expect(await checkPassword(req, ["sign-in", "email"])).toBe(req);
    const get = new Request("http://localhost/api/auth/get-session");
    expect(await checkPassword(get, ["get-session"])).toBe(get);
  });
});
