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
  /**
   * The project was saved with an older dataset than the live one now on screen:
   * the results shown differ from the stored ones, so saving is offered even with
   * no unsaved changes.
   */
  stale?: { savedVersion: string; liveVersion: string } | null;
  /**
   * After a save fails because this browser can't change the project (forbidden)
   * or it no longer exists (not-found): saves the current inputs as a new project.
   */
  onSaveAsNew?: () => void;
  /** The first form input named by a failed save's 422, in form order, for "Go to the first error". */
  firstErrorField?: string | null;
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
        body: "This browser no longer has the key that lets it change this project. Save it as a new project to keep your changes.",
      };
    case "not-found":
      return { title: "Your changes weren't saved", body: "This project no longer exists. Save it as a new project to keep your changes." };
    default:
      return {
        title: "Your project wasn't saved",
        body: "Something went wrong on our side. Your inputs and results are still here, so nothing is lost. Try again in a moment.",
        reference: failure.kind === "server" ? failure.reference : null,
      };
  }
}

/** A failure that retrying the same save can't fix: the fix is to save a new project. */
const needsNewProject = (status: SaveStatus) =>
  status.state === "failed" && (status.failure.kind === "forbidden" || status.failure.kind === "not-found");

/** What the one persistent live region says, so screen readers announce each change of state. */
function announcement(status: SaveStatus): string {
  switch (status.state) {
    case "saving":
      return "Saving your project…";
    case "saved":
      return "Project saved. The project link is shown below.";
    default:
      return "";
  }
}

/** The Save button and its states (mockups 9 and 10). Results stay live in every state. */
export function SaveBar({
  projectName,
  saved,
  dirty,
  stale = null,
  canSave,
  online,
  status,
  onSave,
  onSaveAsNew,
  firstErrorField = null,
  signInToSave,
}: SaveBarProps) {
  const linkId = useId();
  const saving = status.state === "saving";
  const saveAsNew = needsNewProject(status) && onSaveAsNew !== undefined;
  const label = saving
    ? "Saving…"
    : saveAsNew
      ? "Save as a new project"
      : status.state === "failed"
        ? "Try again"
        : saved
          ? "Save changes"
          : "Save";
  const disabled =
    saving || !online || !canSave || (saved !== null && !dirty && stale === null && status.state !== "failed");

  const meta = saved
    ? `Saved ${formatSavedAt(saved.savedAt)} · dataset ${saved.datasetVersion} (synthetic)${dirty ? " · unsaved changes" : ""}`
    : "Not saved yet · results are calculated in your browser";

  return (
    <section aria-label="Save project" className="rounded-lg border bg-card p-4 shadow-sm">
      {/* Always mounted, so the change of text is announced (a live region inserted already filled often isn't). */}
      <p role="status" className="sr-only">
        {announcement(status)}
      </p>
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
            onClick={saveAsNew ? onSaveAsNew : onSave}
            disabled={disabled}
            aria-disabled={disabled}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-md px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60",
              saved && status.state !== "failed" && stale === null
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

      {stale && status.state === "idle" && (
        <div className="mt-3 flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            <strong className="block">Assessed with an older dataset</strong>
            This project was saved with synthetic dataset {stale.savedVersion}. The results below are calculated with the
            live dataset {stale.liveVersion}, so they may differ from the saved ones. Save to store the new results.
          </p>
        </div>
      )}

      {saving && (
        <div className="mt-3 flex gap-2 rounded-md border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden="true" />
          <p>
            <strong className="block">Saving your project…</strong>
            The server is checking your inputs and recalculating the same scores with the live dataset. You can keep
            reading the results.
          </p>
        </div>
      )}

      {status.state === "saved" && saved && (
        <div className="mt-3 flex gap-2 rounded-md border border-teal/40 bg-teal/5 p-3 text-sm text-teal-950">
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
        <FailureBox failure={status.failure} firstErrorField={firstErrorField} />
      )}
    </section>
  );
}

function FailureBox({ failure, firstErrorField }: { failure: SaveFailure; firstErrorField: string | null }) {
  const { title, body, reference } = failureMessage(failure);
  // A 422 that names no form input (for example appliedHazards) has nowhere to link to: show its messages here.
  const otherMessages =
    failure.kind === "validation" && !firstErrorField ? [...new Set(Object.values(failure.fields))] : [];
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
        {failure.kind === "validation" && firstErrorField && (
          <>
            {" "}
            <a href={`#field-${firstErrorField}`} className="font-semibold underline">
              Go to the first error
            </a>
          </>
        )}
        {otherMessages.length > 0 && (
          <ul className="mt-1.5 list-disc pl-5">
            {otherMessages.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        )}
        {reference && <p className="mt-1.5 text-xs text-red-800">Reference: {reference} (quote this if you report the problem)</p>}
      </div>
    </div>
  );
}
