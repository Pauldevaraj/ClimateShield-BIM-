"use client";

/**
 * Who is signed in, for the screens (ticket 13). Reads Neon Auth's session
 * through this app's /api/auth proxy. "disabled" means this deployment has no
 * accounts configured (the proxy answers 404), so saving stays anonymous.
 */
import { useEffect, useState } from "react";

export type Account =
  | { state: "loading" }
  | { state: "disabled" }
  | { state: "signed-out" }
  | { state: "signed-in"; user: { id: string; name: string; email: string } };

const listeners = new Set<() => void>();
let cache: Account = { state: "loading" };
let inflight: Promise<void> | null = null;

async function load(): Promise<void> {
  let next: Account;
  try {
    const res = await fetch("/api/auth/get-session", { cache: "no-store", headers: { Accept: "application/json" } });
    if (res.status === 404) next = { state: "disabled" };
    else if (!res.ok) next = { state: "signed-out" };
    else {
      const body = (await res.json().catch(() => null)) as { user?: { id: string; name?: string; email?: string } } | null;
      next = body?.user
        ? { state: "signed-in", user: { id: String(body.user.id), name: body.user.name ?? "", email: body.user.email ?? "" } }
        : { state: "signed-out" };
    }
  } catch {
    next = { state: "signed-out" };
  }
  cache = next;
  listeners.forEach((l) => l());
}

/** Re-reads the session, e.g. after signing in or out. */
export function refreshAccount(): Promise<void> {
  inflight = load().finally(() => (inflight = null));
  return inflight;
}

export function useAccount(): Account {
  const [account, setAccount] = useState<Account>(cache);
  useEffect(() => {
    const update = () => setAccount(cache);
    listeners.add(update);
    if (cache.state === "loading" && !inflight) void refreshAccount();
    else update();
    return () => {
      listeners.delete(update);
    };
  }, []);
  return account;
}

/** Up to two initials for the avatar. */
export function initials(name: string, email: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 0 ? words.slice(0, 2).map((w) => w[0]) : [email[0] ?? "?"];
  return letters.join("").toUpperCase();
}
