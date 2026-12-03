// Runs against a real, migrated database only when TEST_DATABASE_URL is set
// (a throwaway Neon branch in CI, ticket 06). Every test runs in a transaction
// that is rolled back, so nothing is left behind.
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const CHECKSUM = "a".repeat(64);

describe.skipIf(!url)("schema constraints (database)", () => {
  const client = new Client({ connectionString: url });

  beforeAll(async () => {
    await client.connect();
  });
  afterAll(async () => {
    await client.end();
  });

  /** Runs `fn` inside a transaction that is always rolled back. */
  async function inRollback(fn: () => Promise<void>) {
    await client.query("begin");
    try {
      await fn();
    } finally {
      await client.query("rollback");
    }
  }

  async function expectError(sql: string, params: unknown[], code: string) {
    await client.query("savepoint s");
    await expect(client.query(sql, params)).rejects.toMatchObject({ code });
    await client.query("rollback to savepoint s");
  }

  async function insertVersion(version: string, checksum: string, isLive = false): Promise<string> {
    const { rows } = await client.query(
      `insert into dataset_versions (version, vulnerability_rules_version, intervention_rules_version, status,
         title, disclaimer, assumptions, vulnerability_assumptions, potential_validation_sources, checksum, is_live)
       values ($1, '0.1.0', '0.1.0', 'synthetic-demonstration', 't', 'd', '[]', '[]', '[]', $2, $3) returning id`,
      [version, checksum, isLive],
    );
    return rows[0].id;
  }

  async function seedLocationAndHazard(dv: string) {
    await client.query(
      `insert into locations (dataset_version_id, location, name, state, provenance, assumptions, sort_order)
       values ($1, 'shah-alam', 'Shah Alam', 'Selangor', 'p', '[]', 0)`,
      [dv],
    );
    await client.query(
      `insert into hazards (dataset_version_id, hazard, label, description, sort_order)
       values ($1, 'flooding', 'Flooding', 'd', 0)`,
      [dv],
    );
    await client.query(`insert into horizons (dataset_version_id, horizon, label, sort_order) values ($1, '2050', '2050', 0)`, [dv]);
  }

  it("stores a missing severity and exposure as NULL and reads them back as null", () =>
    inRollback(async () => {
      const dv = await insertVersion("t-null", CHECKSUM);
      await seedLocationAndHazard(dv);
      await client.query(
        `insert into severity_values (dataset_version_id, location, hazard, horizon) values ($1, 'shah-alam', 'flooding', '2050')`,
        [dv],
      );
      await client.query(
        `insert into exposure_values (dataset_version_id, location, hazard) values ($1, 'shah-alam', 'flooding')`,
        [dv],
      );
      const { rows } = await client.query(
        `select s.severity, e.exposure from severity_values s join exposure_values e using (dataset_version_id, location, hazard) where dataset_version_id = $1`,
        [dv],
      );
      expect(rows).toEqual([{ severity: null, exposure: null }]);
    }));

  it("rejects 0 and out-of-range ordinals", () =>
    inRollback(async () => {
      const dv = await insertVersion("t-range", CHECKSUM);
      await seedLocationAndHazard(dv);
      for (const value of [0, 6]) {
        await expectError(
          `insert into severity_values values ($1, 'shah-alam', 'flooding', '2050', $2)`,
          [dv, value],
          "23514", // check_violation
        );
      }
    }));

  it("rejects enum values that are not in lib/types.ts", () =>
    inRollback(async () => {
      const dv = await insertVersion("t-enum", CHECKSUM);
      await expectError(
        `insert into hazards (dataset_version_id, hazard, label, description, sort_order) values ($1, 'drought', 'x', 'x', 0)`,
        [dv],
        "22P02", // invalid_text_representation
      );
      await expectError(
        `insert into projects (name, location, building_type, design_lifespan, horizon, characteristics)
         values ('P', 'kuala-lumpur', 'school', 50, '2050', '{}')`,
        [],
        "22P02",
      );
    }));

  it("allows only one live dataset version", () =>
    inRollback(async () => {
      await client.query("update dataset_versions set is_live = false where is_live");
      await insertVersion("t-live-1", "b".repeat(64), true);
      await insertVersion("t-live-2", "c".repeat(64), false);
      await expectError(
        `update dataset_versions set is_live = true where version = 't-live-2'`,
        [],
        "23505", // unique_violation
      );
    }));

  it("rejects mapping one characteristic to two hazards (D4)", () =>
    inRollback(async () => {
      const dv = await insertVersion("t-d4", CHECKSUM);
      for (const [i, h] of ["flooding", "extreme-rainfall"].entries()) {
        await client.query(
          `insert into hazards (dataset_version_id, hazard, label, description, sort_order) values ($1, $2, 'x', 'x', $3)`,
          [dv, h, i],
        );
      }
      await client.query(
        `insert into characteristics (dataset_version_id, characteristic, label, help, sort_order) values ($1, 'floorElevation', 'x', 'x', 0)`,
        [dv],
      );
      await client.query(
        `insert into hazard_characteristics values ($1, 'flooding', 'floorElevation')`,
        [dv],
      );
      await expectError(
        `insert into hazard_characteristics values ($1, 'extreme-rainfall', 'floorElevation')`,
        [dv],
        "23505",
      );
    }));

  it("rejects invalid projects and keeps dataset versions used by assessments", () =>
    inRollback(async () => {
      await expectError(
        `insert into projects (name, location, building_type, design_lifespan, horizon, characteristics)
         values ('P', 'shah-alam', 'school', 30, '2050', '{}')`,
        [],
        "23514",
      );
      await expectError(
        `insert into projects (name, location, building_type, design_lifespan, horizon, characteristics)
         values ('', 'shah-alam', 'school', 50, '2050', '{}')`,
        [],
        "23514",
      );
      const dv = await insertVersion("t-restrict", CHECKSUM);
      const { rows } = await client.query(
        `insert into projects (name, location, building_type, design_lifespan, horizon, characteristics, applied_hazards)
         values ('P', 'shah-alam', 'school', 50, '2050', '{}', '{flooding}') returning id, applied_hazards`,
      );
      expect(rows[0].id).toMatch(/^[0-9a-f-]{36}$/);
      await client.query(
        `insert into assessments (project_id, dataset_version_id, input_snapshot, result_snapshot) values ($1, $2, '{}', '{}')`,
        [rows[0].id, dv],
      );
      await expectError(`delete from dataset_versions where id = $1`, [dv], "23001"); // restrict_violation
    }));

  it("lets the app role add and read dataset promotions but never change or remove them", async (ctx) => {
    const { rows } = await client.query(`select exists (select 1 from pg_roles where rolname = 'climateshield_app') as ok`);
    if (!rows[0].ok) return ctx.skip(); // a branch without the app role
    const priv = async (p: string) =>
      (await client.query(`select has_table_privilege('climateshield_app', 'dataset_promotions', $1) as ok`, [p])).rows[0].ok;
    expect(await priv("SELECT")).toBe(true);
    expect(await priv("INSERT")).toBe(true);
    expect(await priv("UPDATE")).toBe(false);
    expect(await priv("DELETE")).toBe(false);
    expect(await priv("TRUNCATE")).toBe(false);
  });

  it("lets the app role add and read dataset versions but change only which one is live (migration 0004)", async (ctx) => {
    const { rows } = await client.query(`select exists (select 1 from pg_roles where rolname = 'climateshield_app') as ok`);
    if (!rows[0].ok) return ctx.skip(); // a branch without the app role
    const tablePriv = async (table: string, p: string) =>
      (await client.query(`select has_table_privilege('climateshield_app', $1, $2) as ok`, [table, p])).rows[0].ok;
    for (const table of [
      "dataset_versions",
      "hazards",
      "horizons",
      "locations",
      "exposure_values",
      "severity_values",
      "characteristics",
      "characteristic_options",
      "hazard_characteristics",
      "building_types",
      "intervention_rules",
      "risk_bands",
    ]) {
      expect(await tablePriv(table, "SELECT"), `${table} SELECT`).toBe(true);
      expect(await tablePriv(table, "INSERT"), `${table} INSERT`).toBe(true);
      expect(await tablePriv(table, "UPDATE"), `${table} UPDATE`).toBe(false);
      expect(await tablePriv(table, "DELETE"), `${table} DELETE`).toBe(false);
      expect(await tablePriv(table, "TRUNCATE"), `${table} TRUNCATE`).toBe(false);
    }
    const columnUpdate = async (column: string) =>
      (await client.query(`select has_column_privilege('climateshield_app', 'dataset_versions', $1, 'UPDATE') as ok`, [column]))
        .rows[0].ok;
    expect(await columnUpdate("is_live")).toBe(true);
    expect(await columnUpdate("promoted_at")).toBe(true);
    expect(await columnUpdate("checksum")).toBe(false);
    expect(await columnUpdate("version")).toBe(false);
  });

  it("lets the app role read Neon Auth user ids when Neon Auth is present", async (ctx) => {
    const { rows } = await client.query(
      `select to_regclass('neon_auth.user') is not null as auth,
              exists (select 1 from pg_roles where rolname = 'climateshield_app') as app`,
    );
    if (!rows[0].auth || !rows[0].app) return ctx.skip(); // a branch without Neon Auth or the app role
    const { rows: grant } = await client.query(
      `select has_column_privilege('climateshield_app', 'neon_auth."user"', 'id', 'SELECT') as ok`,
    );
    expect(grant[0].ok).toBe(true);
  });
});
