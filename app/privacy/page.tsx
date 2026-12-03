import type { Metadata } from "next";
import { AppChrome } from "@/components/climate-shield-app";

export const metadata: Metadata = { title: "Privacy notice · ClimateShield BIM" };

/** Owner's contact for privacy requests (approved 3 December 2026). */
const CONTACT = "pillaisaul@gmail.com";

/** Screen 16: plain-language notice under Malaysia's Personal Data Protection Act 2010. */
export default function PrivacyPage() {
  return (
    <AppChrome>
      <main className="mx-auto max-w-[1360px] px-4 py-6 sm:px-8">
        <article className="max-w-[760px] rounded-lg border bg-card p-5 text-sm leading-relaxed shadow-sm sm:p-6">
          <h1 className="text-xl font-bold">Privacy notice</h1>
          <p className="text-xs text-muted-foreground">Draft · last updated 3 December 2026</p>

          <h2 className="mt-5 text-[15px] font-bold">Who is responsible</h2>
          <p>
            ClimateShield BIM is a proof-of-concept run by the project owner. Contact:{" "}
            <a className="text-teal-700 underline" href={`mailto:${CONTACT}`}>
              {CONTACT}
            </a>
            .
          </p>

          <h2 className="mt-5 text-[15px] font-bold">What we collect</h2>
          <ul className="list-disc pl-5">
            <li>Your name and email address, when you create an account.</li>
            <li>The projects you save: building inputs, the location and the results.</li>
            <li>IFC files you upload, only until the five building values are read from them.</li>
            <li>Technical logs to keep the service working, with personal details removed.</li>
          </ul>

          <h2 className="mt-5 text-[15px] font-bold">Why</h2>
          <p>
            To let you sign in, save projects and come back to them. We don&apos;t sell your data, use it for
            advertising or share it with anyone else.
          </p>

          <h2 className="mt-5 text-[15px] font-bold">Where it is stored</h2>
          <p>
            On servers in <strong>Singapore</strong>, which is outside Malaysia. Our providers are Neon (database and
            sign-in) and Vercel (hosting and file storage).
          </p>

          <h2 className="mt-5 text-[15px] font-bold">How long we keep it</h2>
          <ul className="list-disc pl-5">
            <li>Uploaded IFC files: deleted within 24 hours of being read.</li>
            <li>Projects saved without an account: deleted after 12 months without changes.</li>
            <li>Your account and projects: until you delete them; then removed within 30 days, including backups.</li>
          </ul>

          <h2 className="mt-5 text-[15px] font-bold">Your rights</h2>
          <p>
            You can ask to see or correct your data, withdraw your consent, or delete your account at any time from{" "}
            <a className="text-teal-700 underline" href="/account">
              Account and privacy
            </a>
            .
          </p>
        </article>
      </main>
    </AppChrome>
  );
}
