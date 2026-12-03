import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountScreen } from "@/components/auth-screens";

export const metadata: Metadata = { title: "Account and privacy · ClimateShield BIM", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense>
      <AccountScreen />
    </Suspense>
  );
}
