import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import crypto from "crypto";
import { resolveAffiliate } from "@/lib/resolve-affiliate";
import { writeCommission } from "@/lib/commission-ledger";

// Receives an instant ping from SiteFlow's Patreon webhook the moment a
// referred customer's pledge for the chatbot builder goes active. See
// AFFILIATE_WEBHOOK_URL / AFFILIATE_WEBHOOK_SECRET in SiteFlow's
// src/app/api/patreon/webhook/route.ts for the sender side.
//
// Body: { slug, customerEmail, occurredAt, sourceEventId, paidAmountCents,
// amountSource }. paidAmountCents = what the customer actually pays per month
// (USD cents); the commission is 30% of it (see src/lib/commission.ts).
//
// This only handles the FIRST purchase in real time. Ongoing monthly
// renewals for the same customer are caught by /api/cron/reconcile-renewals
// polling SiteFlow daily, since Patreon's webhook doesn't reliably signal
// "this month's charge succeeded" on its own.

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

  const supabase = createAdminClient();

  const affiliate = await resolveAffiliate(supabase, String(slug), customerEmail);
  if (!affiliate) {
    // Unknown / unapproved affiliate, or self-purchase — nothing to credit.
    // Still 200 so SiteFlow doesn't retry forever on something that will
    // never resolve.
    return NextResponse.json({ ok: true, note: "No matching approved affiliate" });
  }

  const when =
    typeof occurredAt === "string" || typeof occurredAt === "number" ? new Date(occurredAt) : new Date();
  const period = (Number.isNaN(when.getTime()) ? new Date() : when).toISOString().slice(0, 7);

  const result = await writeCommission(supabase, {
    affiliateId: affiliate.id,
    customerEmail,
    period,
    source: "webhook",
    sourceEventId: String(sourceEventId),
    paidAmountCents,
    amountSource,
  });

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }
  if (!result.created) {
    // Same event already recorded, or this affiliate+customer+month already
    // exists (e.g. a tier update later in the same month). Not a new sale.
    return NextResponse.json({ ok: true, note: "Already recorded for this period" });
  }

  return NextResponse.json({ ok: true });
}
