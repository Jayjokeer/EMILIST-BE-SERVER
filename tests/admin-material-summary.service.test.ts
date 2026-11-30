import test from "node:test";
import assert from "node:assert/strict";
import { materialSummaryRange } from "../src/services/admin-material.service";

test("material summary builds an inclusive custom range and adjacent comparison period", () => {
  const result = materialSummaryRange(undefined, "2026-11-01", "2026-11-30");

  assert.equal(result.range, "custom");
  assert.equal(result.days, 30);
  assert.equal(result.currentStart.toISOString(), "2026-11-01T00:00:00.000Z");
  assert.equal(result.currentEnd.toISOString(), "2026-11-30T23:59:59.999Z");
  assert.equal(result.previousStart.toISOString(), "2026-10-02T00:00:00.000Z");
  assert.equal(result.previousEnd.toISOString(), "2026-11-01T00:00:00.000Z");
});

test("material summary retains named ranges when custom dates are absent", () => {
  const now = new Date("2026-11-30T12:00:00.000Z");
  const result = materialSummaryRange("7d", undefined, undefined, now);
  assert.equal(result.range, "7d");
  assert.equal(result.days, 7);
});
