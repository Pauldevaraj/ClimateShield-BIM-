import { apiError, withErrorHandling } from "@/lib/server/api-response";
import { getDb } from "@/lib/server/db";
import { loadDatasetVersion, type LoadedDataset } from "@/lib/server/datasets";
import { canView, parseProjectId } from "@/lib/server/project-access";
import { findAssessment } from "@/lib/server/projects";
import { renderReport } from "@/lib/server/report-pdf";
import { currentUser } from "@/lib/server/session";
import { buildReportModel, reportFileName } from "@/lib/report";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** Drawing a PDF takes about a second; this caps a stuck render. */
export const maxDuration = 30;

const notFound = () => apiError(404, "not_found", "No such assessment.");

/** Dataset versions never change once imported, so each is loaded once per server instance. */
const datasets = new Map<string, Promise<LoadedDataset | null>>();
function datasetFor(id: string): Promise<LoadedDataset | null> {
  let found = datasets.get(id);
  if (!found) {
    found = loadDatasetVersion(getDb(), id);
    datasets.set(id, found);
    // Only a loaded version is kept: a failure or a missing version is tried again next time.
    found.then(
      (loaded) => loaded ?? datasets.delete(id),
      () => datasets.delete(id),
    );
  }
  return found;
}

/**
 * GET /api/v1/assessments/{id}/report.pdf (ticket 16): the PDF report of one
 * stored assessment, drawn from its stored snapshot with the dataset version
 * it was calculated with, so it matches what was on screen.
 *
 * Same read rule as its project: an anonymous project's reports are readable
 * by anyone with the link; an owned project's only by its owner. Anyone else,
 * or an unknown id, gets 404.
 */
export const GET = withErrorHandling(async (_request: Request, context: { params: Promise<{ id: string }> }) => {
  const id = parseProjectId((await context.params).id);
  if (!id.ok) return notFound();

  const stored = await findAssessment(getDb(), id.value);
  if (!stored) return notFound();
  const viewerId = stored.project.ownerId === null ? null : ((await currentUser())?.id ?? null);
  if (!canView(stored.project, viewerId)) return notFound();

  const dataset = await datasetFor(stored.datasetVersionId);
  if (!dataset) throw new Error(`dataset version ${stored.datasetVersion} of an assessment is missing`);

  const model = buildReportModel({
    projectName: stored.project.name,
    assessmentId: stored.assessmentId,
    savedAt: stored.savedAt,
    datasetVersion: stored.datasetVersion,
    input: { ...stored.inputSnapshot.input, projectName: stored.project.name },
    appliedHazards: stored.inputSnapshot.appliedHazards,
    result: stored.resultSnapshot,
    data: dataset.data,
  });
  const pdf = await renderReport(model);
  return new Response(new Uint8Array(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${reportFileName(stored.project.name, stored.savedAt)}"`,
      "Content-Length": String(pdf.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
