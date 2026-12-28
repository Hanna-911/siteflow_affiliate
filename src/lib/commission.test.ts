import test from "node:test";
import assert from "node:assert/strict";
import { buildCommission, commissionCents, parseSaleCents } from "./commission.ts";

test("flat $7.00 whatever the customer paid", () => {
  assert.equal(commissionCents(3599), 700);
  assert.equal(commissionCents(3999), 700);
  assert.equal(buildCommission(3599, "payload").amount_usd, 7);
  assert.equal(buildCommission(3999, "config").amount_usd, 7);
});

test("row carries sale, null rate and source for audit", () => {
  assert.deepEqual(buildCommission(3599, "payload"), {
    sale_amount_usd: 35.99,
    commission_rate: null,
    amount_usd: 7,
    amount_source: "payload",
  });
});

test("missing / invalid amount -> default sale, still $7, marked default", () => {
  for (const bad of [undefined, null, "abc", 12.5, -5, 50, 99999999, NaN]) {
    const r = buildCommission(bad, "payload");
    assert.equal(r.sale_amount_usd, 39.99);
    assert.equal(r.amount_usd, 7);
    assert.equal(r.amount_source, "default");
  }
});

test("parseSaleCents accepts numeric strings, rejects floats and out of range", () => {
  assert.equal(parseSaleCents("3599"), 3599);
  assert.equal(parseSaleCents(3599.5), null);
  assert.equal(parseSaleCents(50), null);
  assert.equal(parseSaleCents(100001), null);
});
