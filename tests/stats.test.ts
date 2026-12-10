// Run with: npm test. Month maths must not depend on the machine's time zone (see lib/stats.ts).
import assert from "node:assert/strict";
import { test } from "node:test";

import { fmt, lastMonthRange, monthBounds, monthRange } from "../lib/stats.ts";

test("month bounds from a YYYY-MM-01 string, across year ends", () => {
  assert.deepEqual(monthBounds("2026-11-01"), { start: "2026-11-01", end: "2026-12-01", prev: "2026-10-01" });
  assert.deepEqual(monthBounds("2027-01-01"), { start: "2027-01-01", end: "2027-02-01", prev: "2026-12-01" });
  assert.deepEqual(monthBounds("2026-12-01"), { start: "2026-12-01", end: "2027-01-01", prev: "2026-11-01" });
});

test("ranges from a Date use its UTC month", () => {
  const lateDec31 = new Date("2026-12-31T23:30:00Z");
  assert.deepEqual(monthRange(lateDec31), { start: "2026-12-01", end: "2027-01-01" });
  assert.deepEqual(lastMonthRange(lateDec31), { start: "2026-11-01", end: "2026-12-01" });
  assert.deepEqual(lastMonthRange("2026-03-31"), { start: "2026-02-01", end: "2026-03-01" });
});

test("fmt never throws on a bad currency code", () => {
  assert.equal(fmt(12.5), "$12.50");
  assert.equal(fmt(12.5, "pesos"), "12.50 pesos");
});
