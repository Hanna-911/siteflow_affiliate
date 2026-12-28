import test from "node:test";
import assert from "node:assert/strict";
import { nextPeriod, firstFreePeriod, periodOf } from "./period.ts";

test("nextPeriod rolls the year", () => {
  assert.equal(nextPeriod("2026-12"), "2027-01");
  assert.equal(nextPeriod("2026-01"), "2026-02");
});
test("firstFreePeriod skips taken months", () => {
  assert.equal(firstFreePeriod("2027-01", new Set()), "2027-01");
  assert.equal(firstFreePeriod("2027-01", new Set(["2027-01"])), "2027-02");
  assert.equal(firstFreePeriod("2027-01", new Set(["2027-01", "2027-02"])), "2027-03");
});
test("periodOf", () => assert.equal(periodOf(new Date("2027-03-31T23:00:00Z")), "2027-03"));
