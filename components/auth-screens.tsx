"use client";

/**
 * Sign in, sign up, reset password and account (ticket 13, mockup screens
 * 12–15). Forms talk to Neon Auth through this app's /api/auth proxy; account
 * deletion goes through DELETE /api/v1/account so the projects go too.
 *
 * Errors are announced (role="alert") and linked to their field with
 * aria-describedby (architecture §10.2). The sign-in and reset messages never
 * say whether an email has an account.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { AppChrome } from "@/components/climate-shield-app";
import { refreshAccount, useAccount } from "@/lib/account";
import { authClient } from "@/lib/auth/client";
import { MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/auth/password";
import { claimAnonymousProjects } from "@/lib/project-api";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

const input =
  "min-h-11 w-full rounded-md border border-slate-400 bg-white px-3 text-sm text-slate-900 aria-[invalid=true]:border-red-700 aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-red-700";
const primary =
  "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-teal px-4 text-sm font-semibold text-white disabled:opacity-60";
const ghost =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-slate-400 bg-white px-4 text-sm font-semibold text-navy disabled:opacity-60";

function AuthCard({
  title,
  subtitle,
  children,
  wide,
  level = 1,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  wide?: boolean;
  /** 2 on the account page, which has its own h1. */
  level?: 1 | 2;
}) {
  const id = useId();
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <section
      aria-labelledby={id}
      className={cn("mx-auto w-full rounded-lg border bg-card p-5 shadow-sm sm:p-6", wide ? "max-w-[720px]" : "max-w-[440px]")}
    >
      <Heading id={id} className={level === 1 ? "text-xl font-bold" : "text-base font-bold"}>
        {title}
      </Heading>
      {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Field({
  label,
  error,
  help,
  aside,
  ...props
}: { label: string; error?: string; help?: string; aside?: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const describedBy = [error && `${id}-e`, help && `${id}-h`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="mb-3.5 flex flex-col gap-1.5">
      <div className="flex justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        {aside}
      </div>
      <input id={id} className={input} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...props} />
      {error && (
        <span id={`${id}-e`} className="text-xs font-semibold text-red-700">
          {error}
        </span>
      )}
      {help && (
        <span id={`${id}-h`} className="text-xs text-muted-foreground">
          {help}
        </span>
      )}
    </div>
  );
}

function Status({
  kind,
  title,
  children,
  id,
}: {
  kind: "error" | "ok" | "info";
  title: string;
  children?: ReactNode;
  id?: string;
}) {
  const styles = {
    error: "border-red-300 bg-red-50 text-red-950",
    ok: "border-teal/40 bg-teal/5 text-teal-950",
    info: "border-sky-200 bg-sky-50 text-sky-950",
  }[kind];
  return (
    <div id={id} role={kind === "error" ? "alert" : "status"} className={cn("my-4 rounded-md border p-3 text-sm", styles)}>
      <strong className="block">{title}</strong>
      {children}
    </div>
  );
}

/** Status code of a failed Neon Auth call (the client throws on failure). */
function statusOf(error: unknown): number | null {
  if (error && typeof error === "object") {
    const e = error as { status?: unknown; error?: { status?: unknown } };
    if (typeof e.status === "number") return e.status;
    if (typeof e.error?.status === "number") return e.error.status;
  }
  return null;
}

const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";

function Page({ children }: { children: ReactNode }) {
  return (
    <AppChrome>
      <main className="mx-auto flex max-w-[1360px] flex-col gap-5 px-4 py-6 sm:px-8">{children}</main>
    </AppChrome>
  );
}

/**
 * Only paths on this site, so a crafted ?next= can't send someone elsewhere
 * after signing in. Resolved like the browser would ("/\\evil.com" is another
 * host), then kept only if the origin is unchanged.
 */
export function safeNext(raw: string | null, origin: string = typeof window === "undefined" ? "http://localhost" : window.location.origin): string {
  if (!raw || !raw.startsWith("/")) return "/";
  try {
    const url = new URL(raw, origin);
    return url.origin === origin ? `${url.pathname}${url.search}${url.hash}` : "/";
  } catch {
    return "/";
  }
}

/** Moves focus to the first field marked invalid, so its error is read out (architecture §10.2). */
function focusFirstInvalid(form: HTMLFormElement | null) {
  requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}

/** Neon Auth's client throws on failure; some calls resolve with { error } instead. Treat both as failures. */
function throwIfError(result: unknown): void {
  const error = (result as { error?: unknown } | null)?.error;
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Screen 12: sign in
// ---------------------------------------------------------------------------

export function SignInScreen() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [error, setError] = useState<{ title: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      throwIfError(
        await authClient.signIn.email({ email: String(form.get("email")), password: String(form.get("password")) }),
      );
      await claimAnonymousProjects();
      await refreshAccount();
      router.push(next);
    } catch (err) {
      const status = statusOf(err);
      setError(
        status === 429
          ? { title: TOO_MANY, body: "" }
          : status !== null && status < 500
            ? { title: "That email and password don't match", body: "Check them and try again, or reset your password." }
            : { title: "Signing in isn't working right now", body: "Try again in a moment." },
      );
      setBusy(false);
    }
  };

  const bad = error !== null && error.title.startsWith("That email");
  const statusId = useId();
  const reset = useSearchParams().get("reset") === "done";
  return (
    <Page>
      <AuthCard title="Sign in" subtitle="Use the email address you signed up with.">
        {reset && !error && <Status kind="ok" title="Your password is changed. Sign in with the new one." />}
        {error && (
          <Status kind="error" title={error.title} id={statusId}>
            {error.body}
          </Status>
        )}
        <form onSubmit={submit} noValidate>
          <Field
            label="Email address"
            name="email"
            type="email"
            autoComplete="email"
            required
            aria-invalid={bad || undefined}
            aria-describedby={bad ? statusId : undefined}
          />
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            aria-invalid={bad || undefined}
            aria-describedby={bad ? statusId : undefined}
            aside={
              <Link href="/reset-password" className="text-sm font-semibold text-teal-700 underline">
                Forgot password?
              </Link>
            }
          />
          <button type="submit" className={primary} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />} Sign in
          </button>
        </form>
        <div className="my-4 flex items-center gap-2.5 text-xs text-muted-foreground before:flex-1 before:border-t after:flex-1 after:border-t">
          or
        </div>
        <Link href={`/sign-up${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className={cn(ghost, "w-full")}>
          Create an account
        </Link>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          <Link href="/" className="text-teal-700 underline">
            Continue without signing in
          </Link>
          : you can still run a screening, but not save it.
        </p>
      </AuthCard>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Screen 13: sign up
// ---------------------------------------------------------------------------

export function SignUpScreen() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [fields, setFields] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const problems: Record<string, string> = {};
    if (!name) problems.name = "Enter your full name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.email = "Enter an email address like name@agency.gov.my.";
    const pw = passwordProblem(password);
    if (pw) problems.password = pw;
    if (!form.get("consent")) problems.consent = "Tick the box to agree before creating an account.";
    setFields(problems);
    setFailure(null);
    if (Object.keys(problems).length > 0) return focusFirstInvalid(formEl);

    setBusy(true);
    try {
      throwIfError(await authClient.signUp.email({ name, email, password }));
      await claimAnonymousProjects();
      await refreshAccount();
      router.push(next);
    } catch (err) {
      const status = statusOf(err);
      // Neon Auth answers 422 when the email is taken. Say so gently, without confirming more than sign-in would.
      setFailure(
        status === 429
          ? TOO_MANY
          : status === 422 || status === 400
            ? "That account couldn't be created. If you already have one, sign in or reset your password."
            : "Signing up isn't working right now. Try again in a moment.",
      );
      setBusy(false);
    }
  };

  return (
    <Page>
      <AuthCard title="Create an account" subtitle="An account lets you save projects and see them in one list.">
        {failure && <Status kind="error" title={failure} />}
        <form onSubmit={submit} noValidate>
          <Field label="Full name" name="name" autoComplete="name" required error={fields.name} />
          <Field label="Work email address" name="email" type="email" autoComplete="email" required error={fields.email} />
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            error={fields.password}
            help="A short phrase is easier to remember than a complex word."
          />
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            <strong>Before you sign up</strong>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              <li>
                We store your <b>name and email</b> and the projects you save. Nothing else.
              </li>
              <li>
                Data is stored in <b>Singapore</b>, which is outside Malaysia.
              </li>
              <li>You can delete your account at any time. Your data is removed within 30 days.</li>
              <li>Projects you don&apos;t touch for 12 months are deleted.</li>
            </ul>
            <Link href="/privacy" className="mt-1.5 inline-block font-semibold text-teal-700 underline">
              Read the full privacy notice
            </Link>
          </div>
          <ConsentBox error={fields.consent} />
          <button type="submit" className={cn(primary, "mt-1.5")} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />} Create account
          </button>
        </form>
        <p className="mt-3.5 text-center text-xs text-muted-foreground">
          Already have an account?{" "}
          <Link href="/sign-in" className="text-teal-700 underline">
            Sign in
          </Link>
        </p>
      </AuthCard>
      <div role="note" className="mx-auto w-full max-w-[440px] rounded-md border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
        <strong className="block">A project saved before signing up</strong>
        If this browser saved a project without an account, it is added to your new account automatically.
      </div>
    </Page>
  );
}

function ConsentBox({ error }: { error?: string }) {
  const id = useId();
  return (
    <div className="mt-3">
      <label className="flex min-h-11 items-start gap-2.5 text-sm">
        <input
          type="checkbox"
          name="consent"
          className="mt-0.5 size-[18px] shrink-0 accent-teal-700"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id : undefined}
        />
        I have read the privacy notice and agree to my data being stored as described.
      </label>
      {error && (
        <span id={id} className="text-xs font-semibold text-red-700">
          {error}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Screen 14: forgot or reset password
// ---------------------------------------------------------------------------

export function ResetPasswordScreen() {
  const params = useSearchParams();
  const token = params.get("token");
  if (params.get("error")) return <ExpiredLink />;
  return token ? <ChooseNewPassword token={token} /> : <AskForLink />;
}

function AskForLink() {
  const [state, setState] = useState<"idle" | "busy" | "sent" | "too-many" | "failed">("idle");
  const [fieldError, setFieldError] = useState<string | undefined>();

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFieldError("Enter the email address you signed up with.");
      return focusFirstInvalid(e.currentTarget);
    }
    setFieldError(undefined);
    setState("busy");
    try {
      throwIfError(
        await authClient.requestPasswordReset({ email, redirectTo: `${window.location.origin}/reset-password` }),
      );
      setState("sent");
    } catch (err) {
      const status = statusOf(err);
      // Any answer about the address itself is shown as "sent", so this page can't reveal who has an account.
      setState(status === 429 ? "too-many" : status !== null && status < 500 ? "sent" : "failed");
    }
  };

  return (
    <Page>
      <AuthCard title="Reset your password" subtitle="Enter your email and we'll send you a link.">
        <form onSubmit={submit} noValidate>
          <Field label="Email address" name="email" type="email" autoComplete="email" required error={fieldError} />
          <button type="submit" className={primary} disabled={state === "busy"}>
            {state === "busy" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />} Send reset link
          </button>
        </form>
        {state === "sent" && (
          <Status kind="ok" title="Check your email">
            If an account uses that address, a reset link is on its way. It works for 1 hour. Check your spam folder if
            it doesn&apos;t arrive in a few minutes.
          </Status>
        )}
        {state === "too-many" && <Status kind="error" title={TOO_MANY} />}
        {state === "failed" && <Status kind="error" title="The link couldn't be sent right now. Try again in a moment." />}
        <p className="mt-3 text-xs">
          <Link href="/sign-in" className="text-teal-700 underline">
            Back to sign in
          </Link>
        </p>
      </AuthCard>
    </Page>
  );
}

function ChooseNewPassword({ token }: { token: string }) {
  const router = useRouter();
  const [fields, setFields] = useState<Record<string, string>>({});
  const [state, setState] = useState<"idle" | "busy" | "expired" | "failed">("idle");

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const password = String(form.get("password") ?? "");
    const again = String(form.get("again") ?? "");
    const problems: Record<string, string> = {};
    const pw = passwordProblem(password);
    if (pw) problems.password = pw;
    else if (password !== again) problems.again = "The two passwords don't match.";
    setFields(problems);
    if (Object.keys(problems).length > 0) return focusFirstInvalid(formEl);
    setState("busy");
    try {
      throwIfError(await authClient.resetPassword({ newPassword: password, token }));
      router.push("/sign-in?reset=done");
    } catch (err) {
      const status = statusOf(err);
      if (status === 422) {
        // The proxy's password rule (only if the form's own check was bypassed).
        setFields({ password: `Use at least ${MIN_PASSWORD_LENGTH} characters.` });
        setState("idle");
        return;
      }
      setState(status !== null && status < 500 && status !== 429 ? "expired" : "failed");
    }
  };

  if (state === "expired") return <ExpiredLink />;
  return (
    <Page>
      <AuthCard title="Choose a new password">
        {state === "failed" && <Status kind="error" title="Your password couldn't be changed right now. Try again in a moment." />}
        <form onSubmit={submit} noValidate>
          <Field
            label="New password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            error={fields.password}
            help={`At least ${MIN_PASSWORD_LENGTH} characters.`}
          />
          <Field label="Type it again" name="again" type="password" autoComplete="new-password" required error={fields.again} />
          <button type="submit" className={primary} disabled={state === "busy"}>
            {state === "busy" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />} Save new password
          </button>
        </form>
      </AuthCard>
    </Page>
  );
}

function ExpiredLink() {
  return (
    <Page>
      <AuthCard title="Choose a new password">
        <Status kind="error" title="This link has expired">
          Reset links work for 1 hour and only once.{" "}
          <Link href="/reset-password" className="font-semibold underline">
            Ask for a new link
          </Link>
          .
        </Status>
      </AuthCard>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Screen 15: account page
// ---------------------------------------------------------------------------

export function AccountScreen() {
  const account = useAccount();
  if (account.state === "loading") {
    return (
      <Page>
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading your account…
        </p>
      </Page>
    );
  }
  if (account.state !== "signed-in") {
    return (
      <Page>
        <AuthCard title="Account and privacy" subtitle="Sign in to see and change your account.">
          <Link href="/sign-in?next=%2Faccount" className={primary}>
            Sign in
          </Link>
        </AuthCard>
      </Page>
    );
  }
  return <AccountDetails user={account.user} />;
}

function AccountDetails({ user }: { user: { name: string; email: string } }) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [nameState, setNameState] = useState<"idle" | "busy" | "saved" | "failed" | "empty">("idle");
  const [resetState, setResetState] = useState<"idle" | "busy" | "sent" | "failed">("idle");
  const [confirm, setConfirm] = useState("");
  const [deleteState, setDeleteState] = useState<"idle" | "busy" | "failed" | "reauth" | "mismatch">("idle");
  const confirmId = useId();

  const saveName = async () => {
    if (!name.trim()) return setNameState("empty");
    setNameState("busy");
    try {
      throwIfError(await authClient.updateUser({ name: name.trim() }));
      await refreshAccount();
      setNameState("saved");
    } catch {
      setNameState("failed");
    }
  };

  const sendReset = async () => {
    setResetState("busy");
    try {
      throwIfError(
        await authClient.requestPasswordReset({ email: user.email, redirectTo: `${window.location.origin}/reset-password` }),
      );
      setResetState("sent");
    } catch {
      setResetState("failed");
    }
  };

  const deleteAccount = async () => {
    if (confirm.trim() !== "DELETE") return setDeleteState("mismatch");
    setDeleteState("busy");
    try {
      const res = await fetch("/api/v1/account", { method: "DELETE" });
      if (res.status === 204) {
        await authClient.signOut().catch(() => {});
        await refreshAccount();
        router.push("/");
        return;
      }
      setDeleteState(res.status === 401 ? "reauth" : "failed");
    } catch {
      setDeleteState("failed");
    }
  };

  return (
    <Page>
      <h1 className="mx-auto w-full max-w-[720px] text-xl font-bold">Account and privacy</h1>
      <AuthCard title="Your details" wide level={2}>
        <div className="grid gap-x-5 sm:grid-cols-2">
          <Field
            label="Full name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameState("idle");
            }}
            autoComplete="name"
            error={nameState === "empty" ? "Enter your full name." : undefined}
          />
          <Field label="Email address" value={user.email} readOnly help="To change your email, contact the project team." />
        </div>
        <button type="button" className={ghost} onClick={saveName} disabled={nameState === "busy"}>
          Save name
        </button>
        {nameState === "saved" && <Status kind="ok" title="Your name is saved." />}
        {nameState === "failed" && <Status kind="error" title="Your name couldn't be saved. Try again in a moment." />}
      </AuthCard>

      <AuthCard title="Password" subtitle="We'll email you a link to choose a new one." wide level={2}>
        <button type="button" className={ghost} onClick={sendReset} disabled={resetState === "busy"}>
          Send password reset link
        </button>
        {resetState === "sent" && <Status kind="ok" title={`A reset link is on its way to ${user.email}.`} />}
        {resetState === "failed" && <Status kind="error" title="The link couldn't be sent. Try again in a moment." />}
      </AuthCard>

      <AuthCard title="Your data" wide level={2}>
        <p className="text-sm text-muted-foreground">
          What we keep and for how long is set out in the{" "}
          <Link href="/privacy" className="text-teal-700 underline">
            privacy notice
          </Link>
          .
        </p>
      </AuthCard>

      <section
        aria-labelledby={`${confirmId}-h`}
        className="mx-auto w-full max-w-[720px] rounded-lg border border-red-300 bg-card p-5 shadow-sm sm:p-6"
      >
        <h2 id={`${confirmId}-h`} className="text-base font-bold text-red-800">
          Delete my account
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          This signs you out, deletes your account and your saved projects, and stops their links from working. It
          can&apos;t be undone. Copies in backups are removed within 30 days.
        </p>
        <div className="mt-3 max-w-[360px]">
          <Field
            label="Type DELETE to confirm"
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value);
              setDeleteState("idle");
            }}
            autoComplete="off"
            error={deleteState === "mismatch" ? "Type DELETE in capital letters to confirm." : undefined}
          />
        </div>
        <button
          type="button"
          onClick={deleteAccount}
          disabled={deleteState === "busy"}
          className="inline-flex min-h-11 items-center gap-2 rounded-md border border-red-700 bg-white px-4 text-sm font-semibold text-red-800 disabled:opacity-60"
        >
          {deleteState === "busy" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />} Delete my account and
          projects
        </button>
        {deleteState === "reauth" && (
          <Status kind="error" title="Sign in again first">
            For your safety, deleting an account needs a recent sign-in.{" "}
            <Link href="/sign-in?next=%2Faccount" className="font-semibold underline">
              Sign in again
            </Link>
            .
          </Status>
        )}
        {deleteState === "failed" && (
          <Status kind="error" title="Your account couldn't be deleted right now. Try again in a moment." />
        )}
      </section>
    </Page>
  );
}
