import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import crypto from "crypto";
import { resolveAffiliate } from "@/lib/resolve-affiliate";

// SiteFlow calls this BEFORE unlocking a 30-day window, to check the affiliate
// link the customer typed. Read-only: it does not create a referral or a
// commission. Same secret as the purchase webhook.
//
// Body: { slug, customerEmail }  ->  { ok: true, valid: boolean, reason? }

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
  const slug = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
  const email = typeof body.customerEmail === "string" ? body.customerEmail.trim().toLowerCase() : "";
  if (!/^[a-z0-9-]{2,64}$/.test(slug) || !email) {
    return NextResponse.json({ ok: true, valid: false, reason: "bad_format" });
  }
  const supabase = createAdminClient();
  const affiliate = await resolveAffiliate(supabase, slug, email, { record: false });
  if (!affiliate) return NextResponse.json({ ok: true, valid: false, reason: "not_found" });
  return NextResponse.json({ ok: true, valid: true });
}
