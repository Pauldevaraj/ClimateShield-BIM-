"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { AlertCircle, CheckCircle2, Copy, Loader2, Save, WifiOff } from "lucide-react";
import type { SaveFailure } from "@/lib/project-api";
import { cn } from "@/lib/utils";

/** True while the browser has a network connection. Starts true so the prerendered page matches. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/** "3 Dec 2026, 7:42 PM" in the viewer's time zone. */
export function formatSavedAt(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(new Date(iso))
    .replace(/\b(am|pm)\b/, (m) => m.toUpperCase());
}

export function OfflineBanner() {
  return (
    <div role="status" className="border-b border-slate-300 bg-slate-100 text-slate-900">
      <p className="mx-auto flex max-w-[1360px] items-start gap-2 px-4 py-2.5 text-sm sm:items-center sm:px-8">
        <WifiOff className="mt-0.5 size-4 shrink-0 sm:mt-0" aria-hidden="true" />
        <span>
          <strong>You&apos;re offline.</strong> Results still work: every score is calculated in your browser. Saving
          is unavailable until you reconnect.
        </span>
      </p>
    </div>
  );
}

export function CopyLinkButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is still selectable in the field next to the button.
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-input bg-white px-3 text-sm font-semibold text-navy"
    >
      <Copy className="size-4" aria-hidden="true" />
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}

export type SaveStatus =
  | { state: "idle" }
  | { state: "saving" }
  | { state: "saved" }
  | { state: "failed"; failure: SaveFailure };

interface SaveBarProps {
  projectName: string;
  /** Set once the project has been saved. */
  saved: { savedAt: string; datasetVersion: string; url: string } | null;
  /** The current inputs or interventions differ from what was saved. */
  dirty: boolean;
  /** The inputs are valid (results are showing). */
  canSave: boolean;
  online: boolean;
  status: SaveStatus;
  onSave: () => void;
  /**
   * Accounts are on and nobody is signed in (ticket 13): a new project can't be
   * saved, so the button becomes a sign-in link. Called before leaving, so the
   * screen can keep the inputs for when the user comes back.
   */
  signInToSave?: { href: string; onLeave: () => void } | null;
}

function failureMessage(failure: SaveFailure): { title: string; body: string; reference?: string | null } {
  switch (failure.kind) {
    case "validation":
      return { title: "Your project wasn't saved", body: "Some inputs need fixing before you can save." };
    case "rate-limited":
      return { title: "Your project wasn't saved", body: "Too many saves in a short time. Wait a minute and try again." };
    case "offline":
      return { title: "Your project wasn't saved", body: "Saving needs a connection. Your inputs and results are still here." };
    case "sign-in-required":
      return { title: "Your project wasn't saved", body: "Sign in to save projects. Your inputs and results are still here." };
    case "forbidden":
      return {
        title: "Your changes weren't saved",
        body: "This browser no longer has the key that lets it change this project. Make a copy to keep your changes.",
      };
    case "not-found":
      return { title: "Your changes weren't saved", body: "This project no longer exists. Save it again to create a new link." };
    default:
      return {
        title: "Your project wasn't saved",
        body: "Something went wrong on our side. Your inputs and results are still here, so nothing is lost. Try again in a moment.",
        reference: failure.kind === "server" ? failure.reference : null,
      };
  }
}

/** The Save button and its states (mockups 9 and 10). Results stay live in every state. */
export function SaveBar({ projectName, saved, dirty, canSave, online, status, onSave, signInToSave }: SaveBarProps) {
  const linkId = useId();
  const saving = status.state === "saving";
  const label = saving ? "Saving…" : status.state === "failed" ? "Try again" : saved ? "Save changes" : "Save";
  const disabled = saving || !online || !canSave || (saved !== null && !dirty && status.state !== "failed");

  const meta = saved
    ? `Saved ${formatSavedAt(saved.savedAt)} · dataset ${saved.datasetVersion} (synthetic)${dirty ? " · unsaved changes" : ""}`
    : "Not saved yet · results are calculated in your browser";

  return (
    <section aria-label="Save project" className="rounded-lg border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-bold">{projectName || "Untitled project"}</p>
          <p className="text-sm text-muted-foreground">{meta}</p>
        </div>
        <div className="flex flex-col items-start gap-1 sm:items-end">
          {signInToSave && !saved ? (
            <>
              <Link
                href={signInToSave.href}
                onClick={signInToSave.onLeave}
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-navy px-4 text-sm font-semibold text-white"
              >
                <Save className="size-4" aria-hidden="true" /> Sign in to save
              </Link>
              <span className="text-xs text-muted-foreground">Saving needs an account. Your inputs stay here.</span>
            </>
          ) : (
          <button
            type="button"
            onClick={onSave}
            disabled={disabled}
            aria-disabled={disabled}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-md px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60",
              saved && status.state !== "failed"
                ? "border border-input bg-white text-navy"
                : "bg-navy text-white",
            )}
          >
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
            {label}
          </button>
          )}
          {!online && <span className="text-xs text-muted-foreground">Saving needs a connection</span>}
        </div>
      </div>

      {saving && (
        <div role="status" className="mt-3 flex gap-2 rounded-md border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden="true" />
          <p>
            <strong className="block">Saving your project…</strong>
            The server is checking your inputs and recalculating the same scores with the live dataset. You can keep
            reading the results.
          </p>
        </div>
      )}

      {status.state === "saved" && saved && (
        <div role="status" className="mt-3 flex gap-2 rounded-md border border-teal/40 bg-teal/5 p-3 text-sm text-teal-950">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal-700" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <strong className="block">Project saved</strong>
            Anyone with this link can view the project and its saved results. Only this browser can change it.
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label htmlFor={linkId} className="w-full text-xs font-semibold text-teal-900">
                Project link
              </label>
              <input
                id={linkId}
                readOnly
                value={saved.url}
                onFocus={(e) => e.currentTarget.select()}
                className="min-h-11 min-w-0 flex-1 rounded-md border border-input bg-white px-3 text-sm"
              />
              <CopyLinkButton url={saved.url} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Saving later changes updates this same project and link.
            </p>
          </div>
        </div>
      )}

      {status.state === "failed" && (
        <FailureBox failure={status.failure} />
      )}
    </section>
  );
}

function FailureBox({ failure }: { failure: SaveFailure }) {
  const { title, body, reference } = failureMessage(failure);
  const firstField = failure.kind === "validation" ? Object.keys(failure.fields)[0] : undefined;
  return (
    <div role="alert" className="mt-3 flex gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-950">
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-700" aria-hidden="true" />
      <div>
        <strong className="block">{title}</strong>
        {body}
        {failure.kind === "sign-in-required" && (
          <>
            {" "}
            <Link href="/sign-in" className="font-semibold underline">
              Sign in
            </Link>
          </>
        )}
        {firstField && (
          <>
            {" "}
            <a href={`#field-${firstField}`} className="font-semibold underline">
              Go to the first error
            </a>
          </>
        )}
        {reference && <p className="mt-1.5 text-xs text-red-800">Reference: {reference} (quote this if you report the problem)</p>}
      </div>
    </div>
  );
}
