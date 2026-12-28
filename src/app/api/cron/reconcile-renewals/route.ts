import { NextResponse } from "next/server";

// RETIRED. Commissions are now booked only when a customer submits an
// affiliate link in SiteFlow (flat $7.00 per 30-day window), so there is
// nothing to reconcile. Kept as a harmless no-op so an old cron call or
// bookmark returns 200 instead of 404.
export async function GET() {
  return NextResponse.json({ ok: true, note: "Retired: commissions come from link submissions" });
}
