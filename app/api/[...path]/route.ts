import { notFound } from "@/lib/server/api-response";

// Unknown /api/* paths answer with the JSON error envelope instead of the HTML 404 page.
export const dynamic = "force-dynamic";

const handler = () => notFound();

export { handler as GET, handler as POST, handler as PUT, handler as PATCH, handler as DELETE };
