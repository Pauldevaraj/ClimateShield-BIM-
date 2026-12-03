// The daily deletion job (ticket 13) against a real, migrated database. Runs
// only when TEST_DATABASE_URL is set; everything happens in a transaction that
// is rolled back.
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/server/db";
import { runRetention } from "@/lib/server/retention";

const url = process.env.TEST_DATABASE_URL;
const NOW = new Date("2027-12-03T00:00:00Z");
const CHARACTERISTICS = JSON.stringify({});

describe.skipIf(!url)("retention job (database)", () => {
  const client = new Client({ connectionString: url });
  const db = drizzle({ client }) as unknown as Database;

  beforeAll(async () => {
    await client.connect();
  });
  afterAll(async () => {
    await client.end();
  });

  async function insertProject(name: string, ownerId: string | null, updatedAt: string): Promise<string> {
    const { rows } = await client.query(
      `insert into projects (name, location, building_type, design_lifespan, horizon, characteristics, owner_id, updated_at)
       values ($1, 'shah-alam', 'school', 50, '2050', $2, $3, $4) returning id`,
      [name, CHARACTERISTICS, ownerId, updatedAt],
    );
    return rows[0].id;
  }

  const ids = async () => (await client.query("select name from projects order by name")).rows.map((r) => r.name);

  it("deletes anonymous projects untouched for 12 months and keeps everything else", async () => {
    await client.query("begin");
    try {
      await client.query("delete from projects");
      await insertProject("anon-old", null, "2026-12-02T23:59:59Z");
      await insertProject("anon-recent", null, "2026-12-03T00:00:01Z");
      const hasAuth = (await client.query("select to_regclass('neon_auth.user') is not null as ok")).rows[0].ok;
      let liveOwner = "owner-without-auth";
      if (hasAuth) {
        const { rows } = await client.query(
          `insert into neon_auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
           values (gen_random_uuid(), 'Test', 'retention-test@example.invalid', false, now(), now()) returning id::text`,
        );
        liveOwner = rows[0].id;
        await insertProject("orphaned", "00000000-0000-4000-8000-000000000000", "2027-12-01T00:00:00Z");
      }
      await insertProject("owned-old", liveOwner, "2020-01-01T00:00:00Z");

      const result = await runRetention(db, NOW);

      expect(result.anonymousDeleted).toBe(1);
      expect(result.ownerCheckRan).toBe(hasAuth);
      if (hasAuth) {
        expect(result.orphanedDeleted).toBe(1);
        expect(await ids()).toEqual(["anon-recent", "owned-old"]);
      } else {
        expect(await ids()).toEqual(["anon-recent", "owned-old"]);
      }
      // Running it again changes nothing.
      expect(await runRetention(db, NOW)).toMatchObject({ anonymousDeleted: 0, orphanedDeleted: 0 });
    } finally {
      await client.query("rollback");
    }
  });
});
