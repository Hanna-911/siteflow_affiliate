// 'YYYY-MM' helpers. A customer's 30-day windows can put two submissions in
// the same calendar month; the ledger is unique per (affiliate, customer,
// period), so the later one is booked in the next free month instead of lost.
export function periodOf(d: Date): string {
  return d.toISOString().slice(0, 7);
}
export function nextPeriod(p: string): string {
  const [y, m] = p.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}
export function firstFreePeriod(start: string, taken: Set<string>): string {
  let p = start;
  for (let i = 0; i < 24 && taken.has(p); i++) p = nextPeriod(p);
  return p;
}
