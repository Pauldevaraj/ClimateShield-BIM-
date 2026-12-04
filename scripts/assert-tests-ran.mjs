// Fails a CI step whose tests were skipped (ticket 06). Database tests skip
// themselves without TEST_DATABASE_URL, which would otherwise pass as green
// while testing nothing. Reads Vitest's JSON report.
//
//   node scripts/assert-tests-ran.mjs <vitest-report.json>
import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/assert-tests-ran.mjs <vitest-report.json>");
  process.exit(2);
}
const report = JSON.parse(readFileSync(file, "utf8"));
const { numTotalTests: total, numPassedTests: passed, numPendingTests: skipped, numTodoTests: todo = 0 } = report;
console.log(`${file}: ${passed} passed, ${skipped} skipped, ${total} in all`);
if (!total || skipped + todo > 0 || passed !== total) {
  console.error(`::error::${file}: every test must run and pass; ${skipped + todo} skipped of ${total}.`);
  process.exit(1);
}
