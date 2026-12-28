// Commission math for the affiliate ledger. Pure (no I/O) so it is unit-tested
// in commission.test.ts. Imported with ".ts"-free paths elsewhere; this file
// has no imports so `node --experimental-strip-types --test` runs it as is.

// LOCKED: flat $7.00 per submitted affiliate link (one per 30-day window),
// whatever the customer paid.
export const FLAT_COMMISSION_CENTS = 700;

// Used only when SiteFlow could not tell us what the customer pays
// (old subscription rows from before the referral tier existed).
export const DEFAULT_SALE_CENTS = 3999;

// Sanity bounds for one month's sale in cents ($1 .. $1,000).
export const MIN_SALE_CENTS = 100;
export const MAX_SALE_CENTS = 100_000;

export type AmountSource = "payload" | "config" | "default";

export function parseSaleCents(v: unknown): number | null {
  let n: number;
  if (typeof v === "number") n = v;
  else if (typeof v === "string" && /^\d{1,9}$/.test(v.trim())) n = parseInt(v.trim(), 10);
  else return null;
  if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
  if (n < MIN_SALE_CENTS || n > MAX_SALE_CENTS) return null;
  return n;
}

export function parseAmountSource(v: unknown): AmountSource {
  return v === "payload" || v === "config" ? v : "default";
}

// Flat commission in cents (the sale amount does not change it).
export function commissionCents(_saleCents?: number): number {
  return FLAT_COMMISSION_CENTS;
}

// What the ledger row stores. commission_rate is null: the commission is flat.
export function buildCommission(saleCentsInput: unknown, sourceInput: unknown) {
  const parsed = parseSaleCents(saleCentsInput);
  const saleCents = parsed ?? DEFAULT_SALE_CENTS;
  const amountSource: AmountSource = parsed === null ? "default" : parseAmountSource(sourceInput);
  return {
    sale_amount_usd: saleCents / 100,
    commission_rate: null as number | null,
    amount_usd: FLAT_COMMISSION_CENTS / 100,
    amount_source: amountSource,
  };
}
