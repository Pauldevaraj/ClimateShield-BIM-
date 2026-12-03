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
import { and, desc, eq, isNull } from "drizzle-orm";
import type { SavedProject } from "@/lib/project-api";
import { calculateSnapshot, type InputSnapshot, type ResultSnapshot } from "@/lib/snapshot";
import type { Database } from "@/lib/server/db";
import { createEditToken } from "@/lib/server/project-access";
import type { LoadedDataset } from "@/lib/server/datasets";
import { assessments, datasetVersions, projects } from "@/lib/server/schema";

export interface StoredProject {
  project: typeof projects.$inferSelect;
  savedAt: Date;
  datasetVersion: string;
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
      savedAt: assessments.createdAt,
      datasetVersion: datasetVersions.version,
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

/** What GET, POST and PUT return. Never includes the owner or the token hash. */
export function toSavedProject(
  stored: StoredProject,
  {
    liveDatasetVersion,
    disclaimer,
    viewerId = null,
  }: { liveDatasetVersion: string | null; disclaimer: string; viewerId?: string | null },
): SavedProject {
  return {
    id: stored.project.id,
    input: stored.inputSnapshot.input,
    appliedHazards: stored.inputSnapshot.appliedHazards,
    createdAt: stored.project.createdAt.toISOString(),
    savedAt: stored.savedAt.toISOString(),
    datasetVersion: stored.datasetVersion,
    liveDatasetVersion,
    result: stored.resultSnapshot,
    disclaimer,
    ownedByYou: viewerId !== null && stored.project.ownerId === viewerId,
  };
}
