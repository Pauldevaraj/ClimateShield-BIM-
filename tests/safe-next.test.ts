// After signing in, ?next= may only lead to a page on this site (ticket 13).
import { describe, expect, it } from "vitest";
import { safeNext } from "@/components/auth-screens";

const ORIGIN = "https://climateshield.example";

describe("safeNext", () => {
  it.each([
    ["/", "/"],
    ["/p/abc?x=1", "/p/abc?x=1"],
    ["/account", "/account"],
  ])("keeps %s", (raw, expected) => {
    expect(safeNext(raw, ORIGIN)).toBe(expected);
  });

  it.each([null, "", "https://evil.example/", "//evil.example/", "/\\evil.example", "javascript:alert(1)", "account"])(
    "sends %s home",
    (raw) => {
      expect(safeNext(raw, ORIGIN)).toBe("/");
    },
  );
});
