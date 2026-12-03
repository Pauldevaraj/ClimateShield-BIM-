import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInScreen } from "@/components/auth-screens";

export const metadata: Metadata = { title: "Sign in · ClimateShield BIM", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense>
      <SignInScreen />
    </Suspense>
  );
}
