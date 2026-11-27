import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import { resolveAffiliate } from "@/lib/resolve-affiliate";
import { writeCommission } from "@/lib/commission-ledger";

// Runs daily (see vercel.json). Pulls the list of currently-active,
// referred chatbot-builder subscribers from SiteFlow and makes sure this
// month's commission (30% of what that customer pays) exists for each one — whether that's the first
// month (in case the instant webhook ping ever failed to arrive) or the
// fifth month in a row (ongoing recurring commission, since Patreon's
// webhook doesn't cleanly announce "renewed this month" on its own).
//
// Safe to run as often as you like: the (affiliate_id, customer_email,
// period) unique constraint on commission_events means re-running this
// mid-month never creates a duplicate for the same customer+month.

function isAuthorizedCron(request: Request) {
  const auth = request.headers.get("authorization");
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;
  return auth === `Bearer ${expected}`;
}

export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const exportUrl = process.env.SITEFLOW_EXPORT_URL;
  const exportSecret = process.env.SITEFLOW_EXPORT_SECRET;
  if (!exportUrl || !exportSecret) {
    return NextResponse.json({ error: "Missing SITEFLOW_EXPORT_URL/SECRET" }, { status: 500 });
  }

  const res = await fetch(exportUrl, {
    headers: { "x-affiliate-export-secret": exportSecret },
    cache: "no-store",
  });
  if (!res.ok) {
    return NextResponse.json(
      { error: `SiteFlow export fetch failed: ${res.status}` },
      { status: 502 }
    );
  }
  const body = await res.json();
  const active: {
    customerEmail: string;
    slug: string;
    updatedAt: string;
    paidAmountCents?: number | null;
    amountSource?: string | null;
  }[] = body.active ?? [];

  const supabase = createAdminClient();
  const period = new Date().toISOString().slice(0, 7);

  let created = 0;
  let skippedUnknownSlug = 0;
  let alreadyExisted = 0;

  for (const entry of active) {
    const customerEmail = entry.customerEmail.trim().toLowerCase();
    const affiliate = await resolveAffiliate(supabase, entry.slug, customerEmail);
    if (!affiliate) {
      skippedUnknownSlug++;
      continue;
    }

    const result = await writeCommission(supabase, {
      affiliateId: affiliate.id,
      customerEmail,
      period,
      source: "reconciliation",
      sourceEventId: `reconciliation:${affiliate.id}:${customerEmail}:${period}`,
      paidAmountCents: entry.paidAmountCents,
      amountSource: entry.amountSource,
    });

    // An error means the next daily run retries. "Not created, no error" =
    // this affiliate+customer+month already exists (e.g. created by the
    // instant webhook) — exactly what we want, nothing to add.
    if (result.error) continue;
    if (result.created) created++;
    else alreadyExisted++;
  }

  return NextResponse.json({
    ok: true,
    period,
    checked: active.length,
    commissionsCreated: created,
    alreadyExisted,
    skippedUnknownSlug,
  });
}
