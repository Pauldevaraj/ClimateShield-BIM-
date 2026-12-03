import type { Metadata } from "next";
import { MyProjectsScreen } from "@/components/my-projects";

export const metadata: Metadata = { title: "My projects · ClimateShield BIM", robots: { index: false, follow: false } };

export default function Page() {
  return <MyProjectsScreen />;
}
