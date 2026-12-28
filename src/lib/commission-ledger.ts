// Server-only. One place that writes a commission row, used by both the
// instant webhook and the daily reconciliation cron.
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildCommission } from "./commission";

export type LedgerInput = {
  affiliateId: string;
  customerEmail: string;
  period: string; // 'YYYY-MM'
  source: "webhook" | "reconciliation";

  sourceEventId: string;
  paidAmountCents: unknown;
  amountSource: unknown;
};

// Returns { created } or { error } (23505 = already recorded for that
// affiliate + customer + month, reported as created:false, not an error).
export async function writeCommission(
  supabase: SupabaseClient,
  input: LedgerInput
): Promise<{ created: boolean; error?: string }> {
  const c = buildCommission(input.paidAmountCents, input.amountSource);

  const full = {
    affiliate_id: input.affiliateId,
    customer_email: input.customerEmail,
    period: input.period,
    amount_usd: c.amount_usd,
    sale_amount_usd: c.sale_amount_usd,
    commission_rate: c.commission_rate,
    amount_source: c.amount_source,
    source: input.source,
    source_event_id: input.sourceEventId,
    status: "pending" as const,
  };

  let res = await supabase
    .from("commission_events")
    .upsert(full, { onConflict: "source_event_id", ignoreDuplicates: true })
    .select();

  // If schema-commission-v2.sql has not been run yet the new columns do not
  // exist. Still record the (correctly computed) commission with the old
  // columns rather than losing it.
  const code = (res.error as { code?: string } | null)?.code;
  if (res.error && (code === "PGRST204" || code === "42703")) {
    const legacy = {
      affiliate_id: full.affiliate_id,
      customer_email: full.customer_email,
      period: full.period,
      amount_usd: full.amount_usd,
      source: full.source,
      source_event_id: full.source_event_id,
      status: full.status,
    };
    res = await supabase
      .from("commission_events")
      .upsert(legacy, { onConflict: "source_event_id", ignoreDuplicates: true })
      .select();
  }

  if (res.error) {
    if ((res.error as { code?: string }).code === "23505") return { created: false };
    return { created: false, error: res.error.message };
  }
  return { created: !!res.data && res.data.length > 0 };
}
