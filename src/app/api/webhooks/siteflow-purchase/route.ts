import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import crypto from "crypto";
import { resolveAffiliate } from "@/lib/resolve-affiliate";
import { writeCommission } from "@/lib/commission-ledger";
import { periodOf, firstFreePeriod } from "@/lib/period";

// Receives the ping from SiteFlow when a Discount-tier customer SUBMITS an
// affiliate link (one submission = one 30-day paid window = one flat $7.00
// commission). Sender: SiteFlow src/app/api/affiliate/submit/route.ts.
//
// Body: { slug, customerEmail, occurredAt, sourceEventId, paidAmountCents,
// amountSource }. paidAmountCents is only stored for audit (what the customer
// paid); the commission is flat (see src/lib/commission.ts).

function isAuthorized(request: Request) {
  const provided = request.headers.get("x-siteflow-webhook-secret");
  const expected = process.env.SITEFLOW_WEBHOOK_SECRET;
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { slug, customerEmail: rawEmail, occurredAt, sourceEventId, paidAmountCents, amountSource } = body;
  if (!slug || !rawEmail || !sourceEventId) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  const customerEmail = String(rawEmail).trim().toLowerCase();
  const eventId = String(sourceEventId).slice(0, 200);

  const supabase = createAdminClient();

  // Retry of the same submission: already booked, nothing to do.
  const { data: same } = await supabase
    .from("commission_events")
    .select("id")
    .eq("source_event_id", eventId)
    .maybeSingle();
  if (same) return NextResponse.json({ ok: true, note: "Already recorded" });

  const affiliate = await resolveAffiliate(supabase, String(slug), customerEmail);
  if (!affiliate) {
    return NextResponse.json({ ok: true, note: "No matching approved affiliate" });
  }

  const parsed =
    typeof occurredAt === "string" || typeof occurredAt === "number" ? new Date(occurredAt) : new Date();
  const when = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

  const { data: existing } = await supabase
    .from("commission_events")
    .select("period")
    .eq("affiliate_id", affiliate.id)
    .eq("customer_email", customerEmail);
  const period = firstFreePeriod(periodOf(when), new Set((existing ?? []).map((r) => r.period as string)));

  const result = await writeCommission(supabase, {
    affiliateId: affiliate.id,
    customerEmail,
    period,
    source: "webhook",
    sourceEventId: eventId,
    paidAmountCents,
    amountSource,
  });

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }
  if (!result.created) {
    return NextResponse.json({ ok: true, note: "Already recorded" });
  }
  return NextResponse.json({ ok: true, commissionUsd: 7, period });
}
