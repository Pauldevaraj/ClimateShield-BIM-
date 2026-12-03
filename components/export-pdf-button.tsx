"use client";

/**
 * Export PDF (ticket 16): downloads the stored assessment's report. Shows
 * progress while the server draws it; offline, the button is off and says
 * why (as the Save button does, screen 10).
 */
import { FileDown, Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { useOnline } from "@/components/save-bar";
import { fetchReport, type SaveFailure } from "@/lib/project-api";
import { cn } from "@/lib/utils";

export function reportFailureMessage(failure: SaveFailure): string {
  switch (failure.kind) {
    case "offline":
      return "The PDF needs a connection. Reconnect and try again.";
    case "rate-limited":
      return "Too many requests. Wait a minute and try again.";
    case "not-found":
    case "forbidden":
      return "This assessment can't be found any more.";
    default:
      return `The PDF couldn't be made. Try again in a moment.${
        failure.kind === "server" && failure.reference ? ` Reference: ${failure.reference}.` : ""
      }`;
  }
}

/** Saves a downloaded file under its name. */
export function saveFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function ExportPdfButton({ assessmentId, className }: { assessmentId: string; className?: string }) {
  const online = useOnline();
  const [state, setState] = useState<{ kind: "idle" | "busy" | "done" } | { kind: "failed"; message: string }>({
    kind: "idle",
  });
  const reasonId = useId();

  const exportPdf = async () => {
    setState({ kind: "busy" });
    try {
      const result = await fetchReport(assessmentId);
      if (!result.ok) return setState({ kind: "failed", message: reportFailureMessage(result.failure) });
      saveFile(result.value.blob, result.value.fileName);
      setState({ kind: "done" });
    } catch {
      setState({ kind: "failed", message: reportFailureMessage({ kind: "server", reference: null }) });
    }
  };

  const busy = state.kind === "busy";
  return (
    <div className={cn("flex flex-col items-start gap-1", className)}>
      <button
        type="button"
        onClick={exportPdf}
        disabled={!online || busy}
        aria-describedby={!online || state.kind === "failed" ? reasonId : undefined}
        className="inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-400 bg-white px-4 text-sm font-semibold text-navy disabled:opacity-60"
      >
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FileDown className="size-4" aria-hidden="true" />}
        {busy ? "Preparing PDF…" : "Export PDF"}
      </button>
      <p id={reasonId} role={state.kind === "failed" ? "alert" : "status"} className="max-w-[260px] text-xs text-muted-foreground">
        {!online
          ? "Offline: the PDF is made on the server, so it needs a connection."
          : state.kind === "failed"
            ? state.message
            : state.kind === "done"
              ? "PDF downloaded."
              : ""}
      </p>
    </div>
  );
}
