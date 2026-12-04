import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    // Component tests (*.test.tsx) choose jsdom with a `@vitest-environment jsdom` comment at the top.
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    // Database tests (tests/**/*.db.test.ts) skip themselves unless TEST_DATABASE_URL is set.
    environment: "node",
    // CI's local Postgres job runs the API tests through node-postgres (tests/support/node-postgres-db.ts).
    setupFiles: process.env.TEST_DB_DRIVER === "pg" ? ["tests/support/node-postgres-db.ts"] : [],
  },
});
