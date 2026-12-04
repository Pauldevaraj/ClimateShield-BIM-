/**
 * The API description (ticket 06): one Zod schema per response, and the list
 * of endpoints with the statuses each can answer.
 *
 * - `tests/api/contract.test.ts` checks real responses from the route handlers
 *   against these schemas, and that every route file has an entry here.
 * - `docs/openapi.json` is generated from this file (`npm run api:docs`) and a
 *   test fails if the committed copy is out of date.
 *
 * Server and tests only. Uses `zod`, already approved (architecture §16.3).
 */
import { z } from "zod";
import type { ApiErrorCode } from "@/lib/server/api-response";
import {
  BUILDING_TYPES,
  CHARACTERISTIC_IDS,
  HAZARD_IDS,
  HORIZONS,
  LOCATION_IDS,
  RISK_BAND_IDS,
} from "@/lib/types";
import { CLIENT_ERROR_KINDS, MAX_CLIENT_ERROR_BYTES } from "@/lib/server/client-errors";

/** Named schemas: each becomes components.schemas.<id> in docs/openapi.json. */
const registry = z.registry<{ id: string; description?: string }>();
function named<T extends z.ZodType>(id: string, schema: T, description?: string): T {
  registry.add(schema, description ? { id, description } : { id });
  return schema;
}

// ---------------------------------------------------------------------------
// Envelope
// ---------------------------------------------------------------------------

export const API_ERROR_CODES = [
  "bad_request",
  "unauthorized",
  "forbidden",
  "not_found",
  "method_not_allowed",
  "payload_too_large",
  "unsupported_media_type",
  "validation_failed",
  "internal_error",
  "service_unavailable",
] as const;

// Every code the routes can send is described, and nothing else (ticket 06).
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const errorCodesMatch: Same<(typeof API_ERROR_CODES)[number], ApiErrorCode> = true;
void errorCodesMatch;

export const ErrorEnvelope = named(
  "ErrorEnvelope",
  z
  .object({
    error: z
      .object({
        code: z.enum(API_ERROR_CODES),
        message: z.string().min(1),
        fields: z.record(z.string(), z.string()).optional(),
      })
      .strict(),
  })
  .strict(),
  "Every failure. Never contains stack traces, SQL or internal ids.",
);

/** `{ data: T }`, named `<id>Envelope`. */
const success = <T extends z.ZodType>(data: T) =>
  named(`${registry.get(data)?.id ?? "Data"}Envelope`, z.object({ data }).strict());

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

const ordinal = z.number().int().min(1).max(5);
/** A missing climate value is null (shown as "unavailable", never 0). */
const ordinalOrNull = ordinal.nullable();
const hazardRecord = <T extends z.ZodType>(value: T) =>
  z.object(Object.fromEntries(HAZARD_IDS.map((h) => [h, value])) as Record<(typeof HAZARD_IDS)[number], T>).strict();

// ---------------------------------------------------------------------------
// GET /api/v1/health
// ---------------------------------------------------------------------------

export const HealthResponse = named(
  "HealthResponse",
  z
  .object({
    status: z.enum(["ok", "degraded"]),
    appVersion: z.string(),
    environment: z.enum(["development", "preview", "production", "test"]),
    commit: z.string().nullable(),
    dataset: z.object({ version: z.string(), source: z.literal("bundled") }).strict(),
    database: z.object({ status: z.enum(["ok", "unreachable"]), latencyMs: z.number().nonnegative() }).strict(),
    time: z.iso.datetime(),
  })
  .strict(),
);

// ---------------------------------------------------------------------------
// GET /api/v1/reference-data
// ---------------------------------------------------------------------------

const ClimateLocation = z
  .object({
    id: z.enum(LOCATION_IDS),
    name: z.string(),
    state: z.string(),
    coordinates: z
      .object({ latitude: z.number(), longitude: z.number(), precision: z.literal("approximate-town-centre") })
      .strict(),
    exposure: hazardRecord(ordinalOrNull),
    severity: z
      .object(Object.fromEntries(HORIZONS.map((y) => [y, hazardRecord(ordinalOrNull)])) as Record<
        (typeof HORIZONS)[number],
        ReturnType<typeof hazardRecord<typeof ordinalOrNull>>
      >)
      .strict(),
    provenance: z.string(),
    assumptions: z.array(z.string()),
  })
  .strict();

const ClimateDataset = z
  .object({
    meta: z
      .object({
        title: z.string(),
        status: z.literal("synthetic-demonstration"),
        version: z.string(),
        disclaimer: z.string().min(1),
        potentialValidationSources: z.array(z.object({ name: z.string(), role: z.string() }).strict()),
        assumptions: z.array(z.string()),
      })
      .strict(),
    hazards: z.array(z.object({ id: z.enum(HAZARD_IDS), label: z.string(), description: z.string() }).strict()),
    horizons: z.array(z.object({ id: z.enum(HORIZONS), label: z.string() }).strict()),
    locations: z.array(ClimateLocation),
    riskBands: z
      .object({
        provisional: z.boolean(),
        bands: z.array(
          z
            .object({ band: z.enum(RISK_BAND_IDS), label: z.string(), min: z.number().int(), max: z.number().int() })
            .strict(),
        ),
      })
      .strict(),
  })
  .strict();

const VulnerabilityRules = z
  .object({
    version: z.string(),
    hazardCharacteristic: hazardRecord(z.enum(CHARACTERISTIC_IDS)),
    characteristics: z.array(
      z
        .object({
          id: z.enum(CHARACTERISTIC_IDS),
          label: z.string(),
          help: z.string(),
          options: z.array(z.object({ id: z.string(), label: z.string(), vulnerability: ordinal }).strict()),
        })
        .strict(),
    ),
    buildingTypes: z.array(
      z
        .object({
          id: z.enum(BUILDING_TYPES),
          label: z.string(),
          criticalityAdjustment: z.union([z.literal(0), z.literal(1)]),
          rationale: z.string(),
        })
        .strict(),
    ),
    assumptions: z.array(z.string()),
  })
  .strict();

const InterventionRules = z
  .object({
    version: z.string(),
    rules: z.array(
      z
        .object({
          id: z.string(),
          hazard: z.enum(HAZARD_IDS),
          characteristic: z.enum(CHARACTERISTIC_IDS),
          title: z.string(),
          description: z.string(),
          rationale: z.string(),
          upgrade: z.record(z.string(), z.string()),
          assumption: z.string(),
        })
        .strict(),
    ),
  })
  .strict();

export const ReferenceDataResponse = named(
  "ReferenceData",
  z
  .object({
    version: z.string(),
    checksum: z.string().regex(/^[0-9a-f]{64}$/),
    climate: ClimateDataset,
    vulnerability: VulnerabilityRules,
    interventions: InterventionRules,
  })
  .strict(),
  "The whole dataset the browser needs. All values are synthetic demonstration values.",
);

// ---------------------------------------------------------------------------
// POST /api/v1/client-errors
// ---------------------------------------------------------------------------

export const ClientErrorRequest = named(
  "ClientErrorReport",
  z
  .object({
    kind: z.enum(CLIENT_ERROR_KINDS),
    message: z.string(),
    page: z.string().optional(),
    source: z.string().optional(),
    line: z.number().int().nonnegative().optional(),
    column: z.number().int().nonnegative().optional(),
  }),
  `At most ${MAX_CLIENT_ERROR_BYTES} bytes.`,
);

export const ClientErrorAccepted = named("ClientErrorAccepted", z.object({ received: z.literal(true) }).strict());

// ---------------------------------------------------------------------------
// Saved projects (ticket 07)
// ---------------------------------------------------------------------------

const ProjectInput = named(
  "ProjectInput",
  z
    .object({
      projectName: z.string().min(1).max(100),
      location: z.enum(LOCATION_IDS),
      buildingType: z.enum(BUILDING_TYPES),
      designLifespan: z.union([z.literal(25), z.literal(50), z.literal(75)]),
      horizon: z.enum(HORIZONS),
      characteristics: z
        .object(Object.fromEntries(CHARACTERISTIC_IDS.map((c) => [c, z.string()])) as Record<
          (typeof CHARACTERISTIC_IDS)[number],
          z.ZodString
        >)
        .strict(),
    })
    .strict(),
);

const AppliedHazards = z.array(z.enum(HAZARD_IDS)).max(HAZARD_IDS.length);

export const SaveRequest = named(
  "SaveRequest",
  z.object({ input: ProjectInput, appliedHazards: AppliedHazards.optional() }).strict(),
);

const HazardResult = named(
  "HazardResult",
  z.discriminatedUnion("status", [
    z
      .object({
        status: z.literal("available"),
        hazard: z.enum(HAZARD_IDS),
        severity: ordinal,
        exposure: ordinal,
        vulnerability: ordinal,
        rawRisk: z.number().int().min(1).max(125),
        score: z.number().int().min(1).max(100),
        band: z.enum(RISK_BAND_IDS),
        characteristic: z.enum(CHARACTERISTIC_IDS),
        characteristicOption: z.string(),
      })
      .strict(),
    // Missing data: no score at all, never 0.
    z
      .object({
        status: z.literal("unavailable"),
        hazard: z.enum(HAZARD_IDS),
        missing: z.array(z.enum(["severity", "exposure", "vulnerability"])).min(1),
      })
      .strict(),
  ]),
);

const OverallPriority = named(
  "OverallPriority",
  z.discriminatedUnion("status", [
    z
      .object({
        status: z.literal("available"),
        hazard: z.enum(HAZARD_IDS),
        score: z.number().int().min(1).max(100),
        band: z.enum(RISK_BAND_IDS),
        partial: z.boolean(),
      })
      .strict(),
    z.object({ status: z.literal("unavailable") }).strict(),
  ]),
  "The highest hazard score (never an average), or unavailable when no hazard could be scored.",
);

const Assessment = named(
  "Assessment",
  z
    .object({
      input: ProjectInput,
      hazards: z.array(HazardResult).length(HAZARD_IDS.length),
      overall: OverallPriority,
    })
    .strict(),
);

const Recommendation = named(
  "Recommendation",
  z
    .object({
      rank: z.number().int().min(1),
      hazard: z.enum(HAZARD_IDS),
      score: z.number().int().min(1).max(100),
      band: z.enum(RISK_BAND_IDS),
      rule: InterventionRules.shape.rules.element,
      currentOption: z.string(),
      proposedOption: z.string(),
      canImprove: z.boolean(),
      vulnerabilityBefore: ordinal.nullable(),
      vulnerabilityAfter: ordinal.nullable(),
      blockedReason: z.enum(["best-category", "criticality-cap", "unavailable"]).nullable(),
    })
    .strict(),
);

const SnapshotExplanation = named(
  "SnapshotExplanation",
  z
    .object({
      datasetVersion: z.string(),
      datasetStatus: z.literal("synthetic-demonstration"),
      criticalityAdjustment: z.number().int().min(0).max(1),
      locationProvenance: z.string(),
      // Labels and band ranges as in that dataset version; absent from results saved before 4 December 2026.
      locationName: z.string().optional(),
      buildingTypeLabel: z.string().optional(),
      riskBands: z
        .array(
          z
            .object({ band: z.enum(RISK_BAND_IDS), label: z.string(), min: z.number().int(), max: z.number().int() })
            .strict(),
        )
        .optional(),
      hazards: z
        .array(
          z
            .object({
              hazard: z.enum(HAZARD_IDS),
              characteristic: z.enum(CHARACTERISTIC_IDS),
              option: z.string().nullable(),
              baseVulnerability: ordinal.nullable(),
              characteristicLabel: z.string().optional(),
              optionLabel: z.string().nullable().optional(),
            })
            .strict(),
        )
        .length(HAZARD_IDS.length),
    })
    .strict(),
);

const ResultSnapshot = named(
  "ResultSnapshot",
  z
    .object({
      assessment: Assessment,
      designLifeEndYear: z.number().int().min(2026),
      recommendations: z.array(Recommendation),
      explanation: SnapshotExplanation,
      scenarioSweep: z
        .object(Object.fromEntries(HORIZONS.map((y) => [y, Assessment])) as Record<(typeof HORIZONS)[number], typeof Assessment>)
        .strict(),
      interventionComparison: z
        .object({
          before: Assessment,
          after: Assessment,
          comparisons: z.array(z.object({ hazard: z.enum(HAZARD_IDS), before: HazardResult, after: HazardResult }).strict()),
          changes: z.array(
            z
              .object({ hazard: z.enum(HAZARD_IDS), characteristic: z.enum(CHARACTERISTIC_IDS), from: z.string(), to: z.string() })
              .strict(),
          ),
        })
        .strict(),
    })
    .strict(),
);

const savedProjectShape = {
  id: z.uuid(),
  assessmentId: z.uuid(),
  input: ProjectInput,
  appliedHazards: AppliedHazards,
  createdAt: z.iso.datetime(),
  savedAt: z.iso.datetime(),
  datasetVersion: z.string(),
  liveDatasetVersion: z.string().nullable(),
  result: ResultSnapshot,
  disclaimer: z.string().min(1),
  ownedByYou: z.boolean(),
};

export const SavedProject = named("SavedProject", z.object(savedProjectShape).strict());

export const CreatedProject = named(
  "CreatedProject",
  z.object({ ...savedProjectShape, editToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/).nullable() }).strict(),
  "An anonymous save's edit token is returned once, here: send it as Authorization: Bearer <token> to change or delete the project. A project saved while signed in belongs to the account and has no token (null).",
);

const ProjectList = named(
  "ProjectList",
  z
    .object({
      items: z.array(
        z
          .object({
            id: z.uuid(),
            assessmentId: z.uuid(),
            name: z.string().min(1),
            location: z.enum(LOCATION_IDS),
            buildingType: z.enum(BUILDING_TYPES),
            savedAt: z.iso.datetime(),
            datasetVersion: z.string(),
            overall: OverallPriority,
          })
          .strict(),
      ),
      page: z.int().min(1),
      pageSize: z.int().min(1).max(50),
      total: z.int().min(0),
      liveDatasetVersion: z.string().nullable(),
    })
    .strict(),
  "One page of the signed-in user's projects with each one's newest result (ticket 14).",
);

export const RenameRequest = named(
  "RenameRequest",
  z.object({ name: z.string().min(1).max(100) }).strict(),
  "The new name, trimmed, 1–100 characters. Nothing else changes.",
);

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ResponseContract {
  description: string;
  /** null: no body (304). */
  body: z.ZodType | null;
}

export interface EndpointContract {
  method: HttpMethod;
  /** OpenAPI path. */
  path: string;
  /** Route file under app/, so the test can check every route is described. */
  routeFile: string;
  summary: string;
  query?: Record<string, { description: string; pattern?: string }>;
  requestBody?: z.ZodType;
  responses: Record<number, ResponseContract>;
}

const RetentionResult = named(
  "RetentionResult",
  z
    .object({
      anonymousDeleted: z.int().min(0),
      orphanedDeleted: z.int().min(0),
      ownerCheckRan: z.boolean(),
    })
    .strict(),
  "What the daily deletion job removed (ticket 13).",
);

const error = (description: string): ResponseContract => ({ description, body: ErrorEnvelope });

export const ENDPOINTS: EndpointContract[] = [
  {
    method: "GET",
    path: "/api/v1/health",
    routeFile: "app/api/v1/health/route.ts",
    summary: "Liveness and database check. 503 when the database does not answer.",
    responses: {
      200: { description: "Healthy", body: success(HealthResponse) },
      503: { description: "Degraded: the database did not answer", body: success(HealthResponse) },
      500: error("Unexpected server error"),
    },
  },
  {
    method: "GET",
    path: "/api/v1/reference-data",
    routeFile: "app/api/v1/reference-data/route.ts",
    summary: "The live dataset version, or a named one. ETag is the version's checksum.",
    query: { version: { description: "A dataset version such as 0.2.0", pattern: "^[0-9A-Za-z][0-9A-Za-z.+-]{0,49}$" } },
    responses: {
      200: { description: "The dataset", body: success(ReferenceDataResponse) },
      304: { description: "Not modified (If-None-Match matched the ETag)", body: null },
      400: error("The version parameter is malformed"),
      404: error("No such dataset version"),
      503: error("No live dataset version"),
      500: error("Unexpected server error"),
    },
  },
  {
    method: "POST",
    path: "/api/v1/client-errors",
    routeFile: "app/api/v1/client-errors/route.ts",
    summary: "A browser error report. Logged, never stored.",
    requestBody: ClientErrorRequest,
    responses: {
      202: { description: "Logged", body: success(ClientErrorAccepted) },
      400: error("The body is not valid JSON, or not a JSON object"),
      413: error(`The body is larger than ${MAX_CLIENT_ERROR_BYTES} bytes`),
      415: error("The body is not application/json"),
      422: error("The report is incomplete; fields says which"),
      500: error("Unexpected server error"),
    },
  },
  {
    method: "GET",
    path: "/api/v1/diagnostics/error",
    routeFile: "app/api/v1/diagnostics/error/route.ts",
    summary: "Forced server error for checking monitoring. Preview and development only; a 404 elsewhere.",
    responses: {
      404: error("Production: no such endpoint"),
      500: error("Preview and development: the forced error"),
    },
  },
  {
    method: "POST",
    path: "/api/v1/projects/{id}/claim",
    routeFile: "app/api/v1/projects/[id]/claim/route.ts",
    summary:
      "Move a project this browser saved anonymously into the signed-in account, proven with its edit token (Authorization: Bearer). The token stops working.",
    responses: {
      200: { description: "Claimed (or already yours)", body: success(SavedProject) },
      401: error("Not signed in"),
      403: error("Missing or wrong edit token"),
      404: error("No such project, or another account's project"),
      500: error("Unexpected server error"),
    },
  },
  {
    method: "DELETE",
    path: "/api/v1/account",
    routeFile: "app/api/v1/account/route.ts",
    summary: "Delete the signed-in user's account in Neon Auth, then their projects (PDPA).",
    responses: {
      204: { description: "Deleted", body: null },
      401: error("Not signed in, or the sign-in is too old: sign in again"),
      503: error("Neon Auth couldn't delete the account right now"),
      500: error("Unexpected server error"),
    },
  },
  {
    method: "GET",
    path: "/api/v1/jobs/retention",
    routeFile: "app/api/v1/jobs/retention/route.ts",
    summary:
      "Daily deletion job, called by Vercel Cron with the CRON_SECRET bearer token. Anything else gets a 404.",
    responses: {
      200: { description: "Deleted counts", body: success(RetentionResult) },
      404: error("Missing or wrong token: no such endpoint"),
      500: error("Unexpected server error"),
    },
  },
  {
    method: "POST",
    path: "/api/v1/projects",
    routeFile: "app/api/v1/projects/route.ts",
    summary: "Save a new project. The server validates the input and calculates the result with the live dataset.",
    requestBody: SaveRequest,
    responses: {
      201: { description: "Saved", body: success(CreatedProject) },
      400: error("The body is not a JSON object, or has unknown fields"),
      401: error("Accounts are on and nobody is signed in"),
      413: error("The body is too large"),
      415: error("The body is not application/json"),
      422: error("The input is invalid; fields gives the same messages the form shows"),
      503: error("No live dataset version, or (production) accounts are not configured"),
      500: error("Unexpected server error"),
    },
  },
  {
    method: "GET",
    path: "/api/v1/projects",
    routeFile: "app/api/v1/projects/route.ts",
    summary: "My projects: the signed-in user's own projects, never anyone else's or anonymous ones.",
    query: {
      sort: { description: "assessed (newest first, default), name, or priority (highest first)", pattern: "^(assessed|name|priority)$" },
      page: { description: "Page number, 1–1000 (default 1)", pattern: "^([1-9][0-9]{0,2}|1000)$" },
      pageSize: { description: "Projects per page, 1–50 (default 20)", pattern: "^[1-9][0-9]?$" },
    },
    responses: {
      200: { description: "One page of projects", body: success(ProjectList) },
      400: error("A query parameter is malformed or unknown"),
      401: error("Not signed in"),
      500: error("Unexpected server error"),
    },
  },
  {
    method: "PATCH",
    path: "/api/v1/projects/{id}",
    routeFile: "app/api/v1/projects/[id]/route.ts",
    summary:
      "Rename a project. Same rights as PUT (the owner, or the edit token of an anonymous project). The stored result is not recalculated.",
    requestBody: RenameRequest,
    responses: {
      200: { description: "Renamed", body: success(SavedProject) },
      400: error("The body is not a JSON object, or has fields other than name"),
      403: error("Anonymous project: missing or wrong edit token"),
      404: error("No such project, or another account's project"),
      413: error("The body is too large"),
      415: error("The body is not application/json"),
      422: error("The name is empty or too long; fields.name says which"),
      500: error("Unexpected server error"),
    },
  },
  {
    method: "POST",
    path: "/api/v1/projects/{id}/duplicate",
    routeFile: "app/api/v1/projects/[id]/duplicate/route.ts",
    summary: "Copy one of your own projects, with its stored result unchanged, as \"Copy of …\". No body.",
    responses: {
      201: { description: "The copy", body: success(SavedProject) },
      401: error("Not signed in"),
      404: error("No such project, another account's project, or an anonymous project"),
      500: error("Unexpected server error"),
    },
  },
  {
    method: "GET",
    path: "/api/v1/assessments/{id}/report.pdf",
    routeFile: "app/api/v1/assessments/[id]/report.pdf/route.ts",
    summary:
      "The PDF report (A4) of one stored assessment, drawn from its stored snapshot with the dataset version it was calculated with. Same read rule as its project.",
    responses: {
      200: { description: "application/pdf, as an attachment", body: null },
      404: error("No such assessment, or one in another account's project"),
      500: error("Unexpected server error"),
    },
  },
  {
    method: "GET",
    path: "/api/v1/projects/{id}",
    routeFile: "app/api/v1/projects/[id]/route.ts",
    summary:
      "A saved project and its stored result. Anonymous projects: anyone with the link. Projects in an account: their owner only (anyone else gets 404).",
    responses: {
      200: { description: "The project", body: success(SavedProject) },
      404: error("No such project (a malformed id is answered the same way)"),
      500: error("Unexpected server error"),
    },
  },
  {
    method: "PUT",
    path: "/api/v1/projects/{id}",
    routeFile: "app/api/v1/projects/[id]/route.ts",
    summary: "Save changes. Needs Authorization: Bearer <edit token>. Recalculates with the live dataset.",
    requestBody: SaveRequest,
    responses: {
      200: { description: "Saved", body: success(SavedProject) },
      400: error("The body is not a JSON object, or has unknown fields"),
      403: error("Missing or wrong edit token"),
      404: error("No such project"),
      413: error("The body is too large"),
      415: error("The body is not application/json"),
      422: error("The input is invalid"),
      503: error("No live dataset version"),
      500: error("Unexpected server error"),
    },
  },
  {
    method: "DELETE",
    path: "/api/v1/projects/{id}",
    routeFile: "app/api/v1/projects/[id]/route.ts",
    summary: "Delete a project and its results. Needs Authorization: Bearer <edit token>.",
    responses: {
      204: { description: "Deleted", body: null },
      403: error("Missing or wrong edit token"),
      404: error("No such project"),
      500: error("Unexpected server error"),
    },
  },
];

/** Any other /api path, any method (app/api/[...path]/route.ts). */
export const UNKNOWN_API_PATH: Pick<EndpointContract, "routeFile" | "responses"> = {
  routeFile: "app/api/[...path]/route.ts",
  responses: { 404: error("No such API endpoint") },
};

/**
 * Neon Auth's own API (sign-up, sign-in, sign-out, password reset), proxied
 * through this app for a first-party cookie (ticket 13). Described by Neon
 * Auth, not here; only the 12-character password rule is ours. 404 when
 * accounts aren't configured.
 */
export const AUTH_PROXY: Pick<EndpointContract, "routeFile"> = {
  routeFile: "app/api/auth/[...path]/route.ts",
};

/** Statuses the platform or proxy can add to any endpoint. */
export const COMMON_RESPONSES: Record<number, ResponseContract> = {
  403: error("A cross-origin write (proxy.ts)"),
  429: { description: "Rate limited by the Vercel Firewall (security/firewall-rules.json)", body: null },
};

// ---------------------------------------------------------------------------
// OpenAPI document
// ---------------------------------------------------------------------------

const COMPONENT_URI = (id: string) => `#/components/schemas/${id}`;

/** A $ref for a named schema; inline otherwise. */
function jsonSchema(schema: z.ZodType) {
  const id = registry.get(schema)?.id;
  return id ? { $ref: COMPONENT_URI(id) } : z.toJSONSchema(schema, { io: "output", unrepresentable: "any" });
}

function componentSchemas(): Record<string, unknown> {
  const { schemas } = z.toJSONSchema(registry, { io: "output", unrepresentable: "any", uri: COMPONENT_URI });
  // OpenAPI components carry neither a dialect nor an id of their own.
  return Object.fromEntries(
    Object.entries(schemas).map(([id, schema]) => {
      const rest: Record<string, unknown> = { ...schema };
      delete rest.$schema;
      delete rest.$id;
      return [id, rest];
    }),
  );
}

export function buildOpenApi(): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const ep of ENDPOINTS) {
    const responses: Record<string, unknown> = {};
    const all = { ...ep.responses, ...(ep.method === "GET" ? { 429: COMMON_RESPONSES[429] } : COMMON_RESPONSES) };
    for (const [status, r] of Object.entries(all).sort(([a], [b]) => Number(a) - Number(b))) {
      responses[status] = r.body
        ? { description: r.description, content: { "application/json": { schema: jsonSchema(r.body) } } }
        : { description: r.description };
    }
    const operation: Record<string, unknown> = { summary: ep.summary, responses };
    const pathParams = [...ep.path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
      name,
      in: "path",
      required: true,
      schema: { type: "string", format: "uuid" },
    }));
    if (pathParams.length) operation.parameters = pathParams;
    if (ep.query) {
      operation.parameters = Object.entries(ep.query).map(([name, q]) => ({
        name,
        in: "query",
        required: false,
        description: q.description,
        schema: q.pattern ? { type: "string", pattern: q.pattern } : { type: "string" },
      }));
    }
    if (ep.requestBody) {
      operation.requestBody = { required: true, content: { "application/json": { schema: jsonSchema(ep.requestBody) } } };
    }
    paths[ep.path] = { ...(paths[ep.path] ?? {}), [ep.method.toLowerCase()]: operation };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "ClimateShield BIM API",
      version: "v1",
      description:
        "Generated from lib/server/api-contract.ts by `npm run api:docs`; do not edit by hand. " +
        "All climate values are synthetic demonstration data.",
    },
    paths,
    components: { schemas: componentSchemas() },
  };
}
