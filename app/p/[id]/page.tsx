import type { Metadata } from "next";
import { SavedProjectPage } from "@/components/saved-project";

export const metadata: Metadata = {
  title: "Saved project · ClimateShield BIM",
  // Shared links are private by obscurity; keep them out of search engines.
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SavedProjectPage id={id} />;
}
