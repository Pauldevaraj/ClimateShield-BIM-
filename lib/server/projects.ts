/**
 * Saved projects in the database (ticket 07).
 *
 * Server-only. A save validates the input against the live dataset (the route
 * does that with readProjectInput), runs the shared engine with that dataset
 * version and stores the input and the result snapshot. The project row and
 * its assessment row are written in one batch, which Neon runs as a single
 * transaction, so a project never exists without a result.
 *
 * Each save adds an assessment row; the newest one is the project's result.
 */
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { ProjectSort, ProjectSummary, SavedProject } from "@/lib/project-api";
import { PROJECT_NAME_MAX_LENGTH } from "@/lib/schema";
import type { OverallPriority } from "@/lib/types";
import { calculateSnapshot, type InputSnapshot, type ResultSnapshot } from "@/lib/snapshot";
import type { Database } from "@/lib/server/db";
import { createEditToken } from "@/lib/server/project-access";
import type { LoadedDataset } from "@/lib/server/datasets";
import { assessments, datasetVersions, projects } from "@/lib/server/schema";

export interface StoredProject {
  project: typeof projects.$inferSelect;
  /** The newest assessment (the shown result). */
  assessmentId: string;
  savedAt: Date;
  datasetVersion: string;
  datasetVersionId: string;
  inputSnapshot: InputSnapshot;
  resultSnapshot: ResultSnapshot;
}

function projectColumns({ input, appliedHazards }: InputSnapshot) {
  return {
    name: input.projectName,
    location: input.location,
    buildingType: input.buildingType,
    designLifespan: input.designLifespan,
    horizon: input.horizon,
    characteristics: input.characteristics,
    appliedHazards,
  };
}

/**
 * Saves a new project. With an owner (a signed-in user's id) it belongs to the
 * account and has no edit token; without one it is anonymous and gets an edit
 * token (only its hash is stored).
 */
export async function createProject(
  db: Database,
  snapshot: InputSnapshot,
  live: LoadedDataset,
  ownerId: string | null = null,
): Promise<{ id: string; editToken: string | null }> {
  const id = randomUUID();
  const { token, hash } = ownerId ? { token: null, hash: null } : createEditToken();
  const resultSnapshot = calculateSnapshot(snapshot.input, snapshot.appliedHazards, live.data);
  await db.batch([
    db.insert(projects).values({ id, ...projectColumns(snapshot), ownerId, editTokenHash: hash }),
    db.insert(assessments).values({ projectId: id, datasetVersionId: live.id, inputSnapshot: snapshot, resultSnapshot }),
  ]);
  return { id, editToken: token };
}

/** Saves changes to an existing project as a new assessment. The caller has checked the edit token. */
export async function updateProject(db: Database, id: string, snapshot: InputSnapshot, live: LoadedDataset): Promise<void> {
  const resultSnapshot = calculateSnapshot(snapshot.input, snapshot.appliedHazards, live.data);
  await db.batch([
    db
      .update(projects)
      .set({ ...projectColumns(snapshot), updatedAt: new Date() })
      .where(eq(projects.id, id)),
    db.insert(assessments).values({ projectId: id, datasetVersionId: live.id, inputSnapshot: snapshot, resultSnapshot }),
  ]);
}

/** The project and its newest stored result, or null. */
export async function findProject(db: Database, id: string): Promise<StoredProject | null> {
  const [project] = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  if (!project) return null;
  const [latest] = await db
    .select({
      assessmentId: assessments.id,
      savedAt: assessments.createdAt,
      datasetVersion: datasetVersions.version,
      datasetVersionId: assessments.datasetVersionId,
      inputSnapshot: assessments.inputSnapshot,
      resultSnapshot: assessments.resultSnapshot,
    })
    .from(assessments)
    .innerJoin(datasetVersions, eq(assessments.datasetVersionId, datasetVersions.id))
    .where(eq(assessments.projectId, id))
    .orderBy(desc(assessments.createdAt))
    .limit(1);
  if (!latest) return null;
  return { project, ...latest };
}

/** Moves an anonymous project into an account: sets the owner and drops the edit token. */
export async function claimProject(db: Database, id: string, ownerId: string): Promise<void> {
  await db
    .update(projects)
    .set({ ownerId, editTokenHash: null, updatedAt: new Date() })
    .where(and(eq(projects.id, id), isNull(projects.ownerId)));
}

/** Deletes every project of an account (account deletion). Returns how many. */
export async function deleteProjectsOf(db: Database, ownerId: string): Promise<number> {
  const deleted = await db.delete(projects).where(eq(projects.ownerId, ownerId)).returning({ id: projects.id });
  return deleted.length;
}

/** Deletes the project and (by cascade) its assessments. */
export async function deleteProject(db: Database, id: string): Promise<void> {
  await db.delete(projects).where(eq(projects.id, id));
}

/** Renames a project. The name is project metadata: stored results keep the inputs they were calculated with. */
export async function renameProject(db: Database, id: string, name: string): Promise<void> {
  await db.update(projects).set({ name, updatedAt: new Date() }).where(eq(projects.id, id));
}

/** "Copy of …", cut to the name limit. */
export function copyName(name: string): string {
  // Same limit as the form (UTF-16 length), cut between characters so an emoji is never split.
  let copy = "";
  for (const char of `Copy of ${name}`) {
    if (copy.length + char.length > PROJECT_NAME_MAX_LENGTH) break;
    copy += char;
  }
  return copy.trimEnd();
}

/**
 * Duplicates a project into `ownerId`'s account (ticket 14): a new project row
 * and a copy of the newest stored result, unchanged (same inputs, dataset
 * version and calculation time). Nothing is recalculated. One batch, so a
 * copy never exists without its result.
 */
export async function duplicateProject(db: Database, source: StoredProject, ownerId: string): Promise<string> {
  const id = randomUUID();
  const { project } = source;
  await db.batch([
    db.insert(projects).values({
      id,
      name: copyName(project.name),
      location: project.location,
      buildingType: project.buildingType,
      designLifespan: project.designLifespan,
      horizon: project.horizon,
      characteristics: project.characteristics,
      appliedHazards: project.appliedHazards,
      ownerId,
      editTokenHash: null,
    }),
    db.insert(assessments).values({
      projectId: id,
      datasetVersionId: source.datasetVersionId,
      inputSnapshot: source.inputSnapshot,
      resultSnapshot: source.resultSnapshot,
      createdAt: source.savedAt,
    }),
  ]);
  return id;
}

const ORDER_BY: Record<ProjectSort, ReturnType<typeof sql>> = {
  assessed: sql`a.created_at desc, p.id`,
  name: sql`lower(p.name), p.name, p.id`,
  priority: sql`(a.result_snapshot->'assessment'->'overall'->>'score')::numeric desc nulls last, a.created_at desc, p.id`,
};

type SummaryRow = {
  id: string;
  assessment_id: string;
  name: string;
  location: ProjectSummary["location"];
  building_type: ProjectSummary["buildingType"];
  saved_at: Date | string;
  dataset_version: string;
  overall: OverallPriority | null;
};

/**
 * One page of an account's projects with each one's newest result (ticket 14).
 * Only `ownerId`'s projects: anonymous projects are never listed.
 */
export async function listProjects(
  db: Database,
  ownerId: string,
  { sort, page, pageSize }: { sort: ProjectSort; page: number; pageSize: number },
): Promise<{ items: ProjectSummary[]; total: number }> {
  const [rows, counted] = await Promise.all([
    db.execute<SummaryRow>(sql`
      select p.id, a.id as assessment_id, p.name, p.location, p.building_type, a.created_at as saved_at, dv.version as dataset_version,
             a.result_snapshot->'assessment'->'overall' as overall
      from ${projects} p
      join lateral (
        select id, created_at, dataset_version_id, result_snapshot from ${assessments}
        where project_id = p.id order by created_at desc limit 1
      ) a on true
      join ${datasetVersions} dv on dv.id = a.dataset_version_id
      where p.owner_id = ${ownerId}
      order by ${ORDER_BY[sort]}
      limit ${pageSize} offset ${(page - 1) * pageSize}`),
    // Counts what the page query can return: projects with at least one result.
    db.execute<{ total: number }>(sql`
      select count(*)::int as total from ${projects} p
      where p.owner_id = ${ownerId} and exists (select 1 from ${assessments} where project_id = p.id)`),
  ]);
  return {
    total: counted.rows[0]?.total ?? 0,
    items: rows.rows.map((r) => ({
      id: r.id,
      assessmentId: r.assessment_id,
      name: r.name,
      location: r.location,
      buildingType: r.building_type,
      savedAt: new Date(r.saved_at).toISOString(),
      datasetVersion: r.dataset_version,
      overall: r.overall ?? { status: "unavailable" },
    })),
  };
}

/** What GET, POST and PUT return. Never includes the owner or the token hash. */
export function toSavedProject(
  stored: StoredProject,
  {
    liveDatasetVersion,
    disclaimer,
    viewerId = null,
  }: { liveDatasetVersion: string | null; disclaimer: string; viewerId?: string | null },
): SavedProject {
  // A rename changes only the project's name, so the stored inputs show the current one.
  const name = stored.project.name;
  const { assessment } = stored.resultSnapshot;
  return {
    id: stored.project.id,
    assessmentId: stored.assessmentId,
    input: { ...stored.inputSnapshot.input, projectName: name },
    appliedHazards: stored.inputSnapshot.appliedHazards,
    createdAt: stored.project.createdAt.toISOString(),
    savedAt: stored.savedAt.toISOString(),
    datasetVersion: stored.datasetVersion,
    liveDatasetVersion,
    result: {
      ...stored.resultSnapshot,
      assessment: { ...assessment, input: { ...assessment.input, projectName: name } },
    },
    disclaimer,
    ownedByYou: viewerId !== null && stored.project.ownerId === viewerId,
  };
}

/** One stored assessment and its project, for the PDF report (ticket 16). */
export interface StoredAssessment {
  project: typeof projects.$inferSelect;
  assessmentId: string;
  savedAt: Date;
  datasetVersion: string;
  datasetVersionId: string;
  inputSnapshot: InputSnapshot;
  resultSnapshot: ResultSnapshot;
}

export async function findAssessment(db: Database, assessmentId: string): Promise<StoredAssessment | null> {
  const [row] = await db
    .select({
      project: projects,
      assessmentId: assessments.id,
      savedAt: assessments.createdAt,
      datasetVersion: datasetVersions.version,
      datasetVersionId: assessments.datasetVersionId,
      inputSnapshot: assessments.inputSnapshot,
      resultSnapshot: assessments.resultSnapshot,
    })
    .from(assessments)
    .innerJoin(projects, eq(assessments.projectId, projects.id))
    .innerJoin(datasetVersions, eq(assessments.datasetVersionId, datasetVersions.id))
    .where(eq(assessments.id, assessmentId))
    .limit(1);
  return row ?? null;
}
