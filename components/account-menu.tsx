"use client";

/**
 * The header's account control (ticket 13, mockup 15): "Sign in" when signed
 * out; when signed in, the avatar opens a menu with the person's name and
 * email, My projects, New screening, Account and privacy, and Sign out.
 * Nothing shows where accounts aren't configured. A disclosure button and a
 * list of links (not an ARIA menu), so keyboard and screen-reader use is plain
 * Tab and Enter; Escape or a click outside closes it.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { initials, refreshAccount, useAccount } from "@/lib/account";
import { authClient } from "@/lib/auth/client";

const item = "flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm text-slate-900 hover:bg-slate-100";

export function AccountMenu() {
  const account = useAccount();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("mousedown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("mousedown", close);
    };
  }, [open]);

  if (account.state === "signed-out") {
    return (
      <Link
        href="/sign-in"
        className="inline-flex min-h-10 items-center rounded-md border border-slate-500 px-4 text-sm font-semibold text-white"
      >
        Sign in
      </Link>
    );
  }
  if (account.state !== "signed-in") return null;

  const { name, email } = account.user;
  const signOut = async () => {
    setOpen(false);
    await authClient.signOut().catch(() => {});
    await refreshAccount();
    router.push("/");
  };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 items-center gap-2.5 rounded-md px-1"
      >
        <span className="hidden text-sm text-slate-200 sm:inline">{name || email}</span>
        <span
          aria-hidden="true"
          className="flex size-9 items-center justify-center rounded-full bg-teal-300 text-[13px] font-bold text-navy"
        >
          {initials(name, email)}
        </span>
        <span className="sr-only">Account menu for {name || email}</span>
      </button>
      {open && (
        <div
          id={menuId}
          className="absolute right-0 top-12 z-20 min-w-[230px] rounded-lg border bg-white p-1.5 text-slate-900 shadow-lg"
        >
          <p className="mb-1 border-b px-3 py-2.5 text-xs text-slate-600">
            <b className="block text-sm text-slate-900">{name}</b>
            {email}
          </p>
          <ul>
            <li>
              <Link href="/projects" className={item} onClick={() => setOpen(false)}>
                My projects
              </Link>
            </li>
            <li>
              <Link href="/" className={item} onClick={() => setOpen(false)}>
                New screening
              </Link>
            </li>
            <li>
              <Link href="/account" className={item} onClick={() => setOpen(false)}>
                Account and privacy
              </Link>
            </li>
            <li>
              <button type="button" className={item} onClick={signOut}>
                Sign out
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
