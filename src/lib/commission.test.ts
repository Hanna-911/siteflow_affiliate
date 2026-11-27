import test from "node:test";
import assert from "node:assert/strict";
import { buildCommission, commissionCents, parseSaleCents } from "./commission.ts";

test("35.99 -> 10.80", () => {
  assert.equal(commissionCents(3599), 1080);
  assert.equal(buildCommission(3599, "payload").amount_usd, 10.8);
});

test("39.99 -> 12.00", () => {
  assert.equal(commissionCents(3999), 1200);
  assert.equal(buildCommission(3999, "config").amount_usd, 12);
});

test("rounds half up to the cent", () => {
  assert.equal(commissionCents(1005), 302); // 301.5 -> 302
  assert.equal(commissionCents(2000), 600);
});

test("row carries sale, rate and source for audit", () => {
  assert.deepEqual(buildCommission(3599, "payload"), {
    sale_amount_usd: 35.99,
    commission_rate: 0.3,
    amount_usd: 10.8,
    amount_source: "payload",
  });
});

test("missing / invalid amount -> default full price, marked default", () => {
  for (const bad of [undefined, null, "abc", 12.5, -5, 50, 99999999, NaN]) {
    const r = buildCommission(bad, "payload");
    assert.equal(r.sale_amount_usd, 39.99);
    assert.equal(r.amount_usd, 12);
    assert.equal(r.amount_source, "default");
  }
});

test("parseSaleCents accepts numeric strings, rejects floats and out of range", () => {
  assert.equal(parseSaleCents("3599"), 3599);
  assert.equal(parseSaleCents(3599.5), null);
  assert.equal(parseSaleCents(100), 100);
  assert.equal(parseSaleCents(99), null);
  assert.equal(parseSaleCents(100001), null);
});

test("unknown source string falls back to default label only if amount missing", () => {
  assert.equal(buildCommission(3599, "weird").amount_source, "default");
});
