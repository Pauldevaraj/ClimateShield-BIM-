"use client";

/**
 * My projects (ticket 14, mockups 17–19): the signed-in user's saved projects
 * with their latest result. A table on wide screens, stacked cards on narrow
 * ones. Each project has Open and a "⋯" menu with Rename, Duplicate and
 * Delete…; deleting asks first, with focus on Cancel.
 *
 * The list comes from GET /api/v1/projects, which only ever returns the
 * signed-in user's own projects.
 */
import Link from "next/link";
import { FolderPlus, Loader2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AppChrome } from "@/components/climate-shield-app";
import { useReferenceData } from "@/components/reference-data-provider";
import { RiskBadge } from "@/components/risk-badge";
import { useAccount } from "@/lib/account";
import { reportFailureMessage, saveFile } from "@/components/export-pdf-button";
import { useOnline } from "@/components/save-bar";
import {
  deleteOwnedProject,
  duplicateProject,
  fetchProjectList,
  fetchReport,
  projectPath,
  renameProject,
  type ApiResult,
  type ProjectList,
  type ProjectSort,
  type ProjectSummary,
  type SaveFailure,
} from "@/lib/project-api";
import { PROJECT_NAME_MAX_LENGTH } from "@/lib/schema";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

const primary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-teal px-4 text-sm font-semibold text-white disabled:opacity-60";
const ghost =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-slate-400 bg-white px-4 text-sm font-semibold text-navy disabled:opacity-60";
const mini =
  "inline-flex min-h-10 min-w-10 items-center justify-center rounded-md border border-slate-400 bg-white px-3 text-sm font-semibold text-navy";
const danger =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-60";

const SORT_LABELS: Record<ProjectSort, string> = {
  assessed: "Last assessed",
  name: "Name",
  priority: "Highest priority",
};

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kuala_Lumpur",
});

function failureMessage(failure: SaveFailure): string {
  switch (failure.kind) {
    case "sign-in-required":
      return "Your sign-in has ended. Sign in again to see your projects.";
    case "rate-limited":
      return "Too many requests. Wait a minute and try again.";
    case "offline":
      return "You're offline. Reconnect and try again.";
    case "not-found":
      return "That project no longer exists.";
    case "validation":
      return Object.values(failure.fields)[0] ?? "Check the name and try again.";
    default:
      return `Something went wrong on the server. Try again.${
        failure.kind === "server" && failure.reference ? ` Reference: ${failure.reference}.` : ""
      }`;
  }
}

function Page({ children }: { children: ReactNode }) {
  return (
    <AppChrome>
      <main className="mx-auto flex max-w-[1360px] flex-col gap-5 px-4 py-6 sm:px-8">{children}</main>
    </AppChrome>
  );
}

export function MyProjectsScreen() {
  const account = useAccount();
  if (account.state === "loading") {
    return (
      <Page>
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading your projects…
        </p>
      </Page>
    );
  }
  if (account.state !== "signed-in") {
    return (
      <Page>
        <section className="mx-auto w-full max-w-[440px] rounded-lg border bg-card p-5 shadow-sm sm:p-6">
          <h1 className="text-xl font-bold">My projects</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {account.state === "disabled"
              ? "Accounts aren't available on this deployment, so there are no saved projects to list."
              : "Sign in to see the projects you've saved."}
          </p>
          {account.state === "signed-out" && (
            <Link href="/sign-in?next=%2Fprojects" className={cn(primary, "mt-4 w-full")}>
              Sign in
            </Link>
          )}
        </section>
      </Page>
    );
  }
  return (
    <Page>
      <ProjectListView />
    </Page>
  );
}

type Loaded = { key: string; result: ApiResult<ProjectList> };
type Dialog = { kind: "rename" | "delete"; project: ProjectSummary; returnFocus: HTMLElement | null } | null;

function ProjectListView() {
  const [sort, setSort] = useState<ProjectSort>("assessed");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [announcement, setAnnouncement] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const sortId = useId();
  const headingId = useId();

  const key = `${sort}:${page}:${reload}`;
  useEffect(() => {
    let current = true;
    fetchProjectList(sort, page, PAGE_SIZE).then((result) => {
      if (!current) return;
      // Past the end (projects were deleted elsewhere): go to the last page instead of an empty table.
      if (result.ok && result.value.items.length === 0 && result.value.total > 0 && page > 1) {
        setPage(Math.ceil(result.value.total / result.value.pageSize));
        return;
      }
      setLoaded({ key, result });
    });
    return () => {
      current = false;
    };
  }, [key, sort, page]);

  const loading = loaded?.key !== key;
  const list = loaded?.result.ok ? loaded.result.value : null;
  const refresh = () => setReload((n) => n + 1);

  const exportPdf = async (project: ProjectSummary) => {
    setOpenMenu(null);
    setBusy(true);
    setAnnouncement({ kind: "ok", text: `Preparing the PDF for "${project.name}"…` });
    try {
      const result = await fetchReport(project.assessmentId);
      if (result.ok) {
        saveFile(result.value.blob, result.value.fileName);
        setAnnouncement({ kind: "ok", text: `Downloaded the PDF for "${project.name}".` });
      } else {
        setAnnouncement({ kind: "error", text: `Couldn't export "${project.name}". ${reportFailureMessage(result.failure)}` });
      }
    } catch {
      setAnnouncement({ kind: "error", text: `Couldn't export "${project.name}". Try again in a moment.` });
    } finally {
      setBusy(false);
    }
  };

  const duplicate = async (project: ProjectSummary) => {
    setOpenMenu(null);
    setBusy(true);
    const result = await duplicateProject(project.id);
    setBusy(false);
    if (result.ok) {
      setAnnouncement({ kind: "ok", text: `Saved a copy as "${result.value.input.projectName}".` });
      refresh();
    } else {
      setAnnouncement({ kind: "error", text: `Couldn't duplicate "${project.name}". ${failureMessage(result.failure)}` });
    }
  };

  /** After a delete the row's menu button goes away, so focus moves to the heading once the list has reloaded. */
  const focusHeadingAfterLoad = useRef(false);
  useEffect(() => {
    if (loading || !focusHeadingAfterLoad.current) return;
    focusHeadingAfterLoad.current = false;
    document.getElementById(headingId)?.focus();
  }, [loading, headingId]);

  const closeDialog = (deleted = false) => {
    const target = dialog?.returnFocus;
    setDialog(null);
    if (deleted) focusHeadingAfterLoad.current = true;
    else requestAnimationFrame(() => (target?.isConnected ? target : document.getElementById(headingId))?.focus());
  };

  const status = announcement && (
    <p
      role={announcement.kind === "error" ? "alert" : "status"}
      className={cn(
        "rounded-md border p-3 text-sm",
        announcement.kind === "error" ? "border-red-300 bg-red-50 text-red-950" : "border-teal/40 bg-teal/5 text-teal-950",
      )}
    >
      {announcement.text}
    </p>
  );

  if (!loading && list && list.total === 0 && page === 1) {
    return (
      <>
        {status}
        <EmptyState headingId={headingId} />
      </>
    );
  }

  return (
    <section aria-labelledby={headingId} className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 id={headingId} tabIndex={-1} className="text-xl font-bold outline-none">
            My projects
          </h1>
          <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
            {list ? `${list.total} ${list.total === 1 ? "project" : "projects"}` : " "}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="flex flex-col gap-1">
            <label htmlFor={sortId} className="text-sm font-semibold">
              Sort by
            </label>
            <select
              id={sortId}
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as ProjectSort);
                setPage(1);
              }}
              className="min-h-11 w-[200px] rounded-md border border-slate-400 bg-white px-3 text-sm"
            >
              {(Object.keys(SORT_LABELS) as ProjectSort[]).map((s) => (
                <option key={s} value={s}>
                  {SORT_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
          <Link href="/" className={primary}>
            New screening
          </Link>
        </div>
      </div>

      {status && <div className="mt-4">{status}</div>}

      {loading && !list && (
        <p role="status" className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading your projects…
        </p>
      )}
      {!loading && loaded && !loaded.result.ok && (
        <div role="alert" className="mt-4 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-950">
          <strong className="block">Your projects couldn&apos;t be loaded.</strong>
          {failureMessage(loaded.result.failure)}{" "}
          {loaded.result.failure.kind === "sign-in-required" ? (
            <Link href="/sign-in?next=%2Fprojects" className="font-semibold underline">
              Sign in
            </Link>
          ) : (
            <button type="button" className="font-semibold underline" onClick={refresh}>
              Try again
            </button>
          )}
        </div>
      )}

      {list && (
        <div aria-busy={loading || busy} className={cn(loading && "opacity-60")}>
          <ProjectTable
            list={list}
            openMenu={openMenu}
            setOpenMenu={setOpenMenu}
            onRename={(project, returnFocus) => setDialog({ kind: "rename", project, returnFocus })}
            onDuplicate={duplicate}
            onExport={exportPdf}
            onDelete={(project, returnFocus) => setDialog({ kind: "delete", project, returnFocus })}
          />
          {list.total > list.pageSize && (
            <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <button type="button" className={ghost} disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
                Previous
              </button>
              <span>
                Page {list.page} of {Math.ceil(list.total / list.pageSize)}
              </span>
              <button
                type="button"
                className={ghost}
                disabled={page * list.pageSize >= list.total || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </div>
      )}

      <p className="mt-4 text-xs text-muted-foreground">
        &ldquo;Older&rdquo; means the project was assessed with a dataset version that is no longer live. Opening it shows
        the saved results.
      </p>

      {dialog?.kind === "rename" && (
        <RenameDialog
          project={dialog.project}
          onClose={() => closeDialog()}
          onRenamed={(name) => {
            setAnnouncement({ kind: "ok", text: `Renamed to "${name}".` });
            closeDialog();
            refresh();
          }}
        />
      )}
      {dialog?.kind === "delete" && (
        <DeleteDialog
          project={dialog.project}
          onClose={() => closeDialog()}
          onDeleted={() => {
            setAnnouncement({ kind: "ok", text: `Deleted "${dialog.project.name}".` });
            closeDialog(true);
            if (list && page > 1 && list.items.length === 1) setPage((p) => p - 1);
            else refresh();
          }}
        />
      )}
    </section>
  );
}

function EmptyState({ headingId }: { headingId: string }) {
  return (
    <section aria-labelledby="empty-title" className="rounded-lg border bg-card px-6 py-12 text-center shadow-sm">
      <h1 id={headingId} tabIndex={-1} className="sr-only">
        My projects
      </h1>
      <FolderPlus className="mx-auto size-14 text-teal" strokeWidth={1.5} aria-hidden="true" />
      <h2 id="empty-title" className="mt-3 text-xl font-bold">
        No saved projects yet
      </h2>
      <p className="mx-auto mt-2 max-w-[460px] text-sm text-muted-foreground">
        Run a screening, then press Save to keep it here. Saved projects show their latest result and when they were
        assessed.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2.5">
        <Link href="/" className={primary}>
          Start a new screening
        </Link>
        <Link href="/" className={ghost}>
          Try the demonstration project
        </Link>
      </div>
    </section>
  );
}

interface RowActions {
  openMenu: string | null;
  setOpenMenu: (id: string | null) => void;
  onRename: (project: ProjectSummary, returnFocus: HTMLElement | null) => void;
  onDuplicate: (project: ProjectSummary) => void;
  onExport: (project: ProjectSummary) => void;
  onDelete: (project: ProjectSummary, returnFocus: HTMLElement | null) => void;
}

function ProjectTable({ list, ...actions }: { list: ProjectList } & RowActions) {
  const { data } = useReferenceData();
  const where = (p: ProjectSummary) =>
    `${data.climate.locations.find((l) => l.id === p.location)?.name ?? p.location} · ${
      data.vulnerability.buildingTypes.find((b) => b.id === p.buildingType)?.label ?? p.buildingType
    }`;
  const older = (p: ProjectSummary) => list.liveDatasetVersion !== null && p.datasetVersion !== list.liveDatasetVersion;

  return (
    <>
      {/* Desktop: table. */}
      <table className="mt-4 hidden w-full border-collapse text-sm md:table">
        <thead>
          <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th scope="col" className="py-2 pr-3 font-semibold">
              Project
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold">
              Overall priority
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold">
              Last assessed
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold">
              Dataset
            </th>
            <th scope="col" className="py-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {list.items.map((p) => (
            <tr key={p.id} className="border-b last:border-0">
              <td className="py-3 pr-3">
                <Link href={projectPath(p.id)} className="font-semibold text-navy underline-offset-2 hover:underline">
                  {p.name}
                </Link>
                <div className="text-xs text-muted-foreground">{where(p)}</div>
              </td>
              <td className="py-3 pr-3">
                <Priority overall={p.overall} />
              </td>
              <td className="py-3 pr-3">{dateFormat.format(new Date(p.savedAt))}</td>
              <td className="py-3 pr-3">
                {p.datasetVersion}
                {older(p) && <OlderTag />}
              </td>
              <td className="py-3 text-right">
                <RowButtons project={p} {...actions} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Narrow screens: stacked cards. */}
      <ul className="mt-4 flex flex-col gap-3 md:hidden">
        {list.items.map((p) => (
          <li key={p.id} className="rounded-lg border bg-white px-4 py-3.5">
            <Link href={projectPath(p.id)} className="text-[15px] font-bold text-navy">
              {p.name}
            </Link>
            <div className="text-xs text-muted-foreground">{where(p)}</div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <Priority overall={p.overall} />
              <span className="text-xs text-muted-foreground">
                {dateFormat.format(new Date(p.savedAt))} · data {p.datasetVersion}
                {older(p) && <OlderTag />}
              </span>
            </div>
            <div className="mt-2.5">
              <RowButtons project={p} wide {...actions} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function OlderTag() {
  return (
    <span className="ml-1.5 rounded-full border border-amber-400 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
      older<span className="sr-only"> dataset version, no longer live</span>
    </span>
  );
}

function Priority({ overall }: { overall: ProjectSummary["overall"] }) {
  const { bandLabel } = useReferenceData();
  if (overall.status === "unavailable") return <RiskBadge band={null} />;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <RiskBadge band={overall.band} label={`${bandLabel(overall.band)} ${overall.score}`} />
      {overall.partial && <span className="text-xs text-muted-foreground">partial</span>}
    </span>
  );
}

function RowButtons({
  project,
  wide,
  openMenu,
  setOpenMenu,
  onRename,
  onDuplicate,
  onExport,
  onDelete,
}: { project: ProjectSummary; wide?: boolean } & RowActions) {
  const online = useOnline();
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const open = openMenu === menuId;

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        setOpenMenu(null);
        button.current?.focus();
      } else if (!root.current?.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("keydown", close);
    document.addEventListener("mousedown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("mousedown", close);
    };
  }, [open, setOpenMenu]);

  const item = "flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm hover:bg-slate-100";
  return (
    <div
      ref={root}
      className={cn("relative inline-flex gap-2", wide && "flex w-full")}
      onBlur={(e) => {
        // Tabbing out of the button and its menu closes the menu.
        if (open && !root.current?.contains(e.relatedTarget as Node | null)) setOpenMenu(null);
      }}
    >
      <Link href={projectPath(project.id)} className={cn(mini, wide && "flex-1")}>
        Open<span className="sr-only"> {project.name}</span>
      </Link>
      <button
        ref={button}
        type="button"
        className={mini}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`More actions for ${project.name}`}
        onClick={() => setOpenMenu(open ? null : menuId)}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div
          id={menuId}
          className="absolute right-0 top-11 z-20 min-w-[200px] rounded-lg border bg-white p-1.5 text-left text-slate-900 shadow-lg"
        >
          <ul>
            <li>
              <button
                type="button"
                className={item}
                onClick={() => {
                  setOpenMenu(null);
                  onRename(project, button.current);
                }}
              >
                Rename
              </button>
            </li>
            <li>
              <button type="button" className={item} onClick={() => onDuplicate(project)}>
                Duplicate
              </button>
            </li>
            <li>
              <button
                type="button"
                className={cn(item, "disabled:opacity-60")}
                onClick={() => onExport(project)}
                disabled={!online}
              >
                Export PDF{!online && <span className="ml-1 text-xs">(needs a connection)</span>}
              </button>
            </li>
            <li>
              <button
                type="button"
                className={cn(item, "text-red-800")}
                onClick={() => {
                  setOpenMenu(null);
                  onDelete(project, button.current);
                }}
              >
                Delete…
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}

/** A modal <dialog>: the browser traps focus, makes the page behind inert and closes on Escape. */
function Modal({
  role,
  labelledBy,
  describedBy,
  onClose,
  children,
}: {
  role?: "alertdialog";
  labelledBy: string;
  describedBy?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      role={role}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[calc(100%-32px)] max-w-[460px] rounded-lg border bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50 sm:p-6"
    >
      {children}
    </dialog>
  );
}

function DeleteDialog({
  project,
  onClose,
  onDeleted,
}: {
  project: ProjectSummary;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const titleId = useId();
  const bodyId = useId();
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });

  const remove = async () => {
    setState({ busy: true, error: null });
    const result = await deleteOwnedProject(project.id);
    if (result.ok || result.failure.kind === "not-found") return onDeleted();
    setState({ busy: false, error: failureMessage(result.failure) });
  };

  return (
    <Modal role="alertdialog" labelledBy={titleId} describedBy={bodyId} onClose={onClose}>
      <h2 id={titleId} className="text-lg font-bold">
        Delete &ldquo;{project.name}&rdquo;?
      </h2>
      <p id={bodyId} className="mt-2.5 text-sm text-slate-700">
        This deletes the project and all its saved results. Anyone you shared the link with will no longer be able to
        open it. This can&apos;t be undone.
      </p>
      {state.error && (
        <p role="alert" className="mt-3 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-950">
          {state.error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-2.5">
        {/* Focus starts on Cancel, so pressing Enter by accident deletes nothing. */}
        <button type="button" className={ghost} onClick={onClose} autoFocus>
          Cancel
        </button>
        <button type="button" className={danger} onClick={remove} disabled={state.busy}>
          {state.busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Delete project
        </button>
      </div>
    </Modal>
  );
}

function RenameDialog({
  project,
  onClose,
  onRenamed,
}: {
  project: ProjectSummary;
  onClose: () => void;
  onRenamed: (name: string) => void;
}) {
  const titleId = useId();
  const inputId = useId();
  const errorId = useId();
  const [name, setName] = useState(project.name);
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const input = useRef<HTMLInputElement>(null);

  const save = async () => {
    const trimmed = name.trim();
    const problem =
      trimmed === ""
        ? "Enter a project name."
        : trimmed.length > PROJECT_NAME_MAX_LENGTH
          ? `Use ${PROJECT_NAME_MAX_LENGTH} characters or fewer.`
          : null;
    if (problem) {
      setState({ busy: false, error: problem });
      input.current?.focus();
      return;
    }
    if (trimmed === project.name) return onClose();
    setState({ busy: true, error: null });
    const result = await renameProject(project.id, trimmed);
    if (result.ok) return onRenamed(result.value.input.projectName);
    setState({ busy: false, error: failureMessage(result.failure) });
    input.current?.focus();
  };

  return (
    <Modal labelledBy={titleId} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        noValidate
      >
        <h2 id={titleId} className="text-lg font-bold">
          Rename project
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">Only the name changes. The saved results stay as they are.</p>
        <div className="mt-4 flex flex-col gap-1">
          <label htmlFor={inputId} className="text-sm font-semibold">
            Project name
          </label>
          <input
            ref={input}
            id={inputId}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (state.error) setState({ busy: false, error: null });
            }}
            maxLength={PROJECT_NAME_MAX_LENGTH + 20}
            autoFocus
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? errorId : undefined}
            className="min-h-11 rounded-md border border-slate-400 px-3 text-sm"
          />
          {state.error && (
            <p id={errorId} role="alert" className="text-sm font-semibold text-red-800">
              {state.error}
            </p>
          )}
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2.5">
          <button type="button" className={ghost} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={state.busy}>
            {state.busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            Save name
          </button>
        </div>
      </form>
    </Modal>
  );
}
