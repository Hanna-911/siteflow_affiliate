# SiteFlow Affiliates

A private, invite-only affiliate tracking site for SiteFlow. Separate
GitHub repo, separate Supabase project, separate Vercel project — this app
never touches SiteFlow's database directly. The two apps talk over two
small HTTP endpoints (see "How the two sites connect" below).

## What this does

- Anyone can request an account at `/register`, but they land in "pending"
  and can't see anything until an admin approves them at `/admin`.
- Once approved, an affiliate gets a default referral link
  (`https://<siteflow-domain>/?ref=<their-slug>`), which they can edit.
- A customer buys the **Chatbot Builder Discount** tier ($35.99) on Patreon, then
  pastes the affiliate's link on SiteFlow (`/dashboard/affiliate-link`). Each
  accepted submission unlocks 30 days of paid features and books a **flat
  $7.00 commission** for that affiliate, shown in their dashboard. Regular-price
  ($39.99) buyers never submit a link and earn the affiliate nothing.
- No cron / reconciliation any more: one submission = one 30-day window = one
  $7.00 row. To earn again the customer must renew on Patreon and submit again.
- Affiliates set a payout method — PayPal, bank details, or Payoneer — from
  `/dashboard/payment`. You pay them manually each month, then click
  "mark paid" in `/admin/affiliates` to clear their pending balance.

## 1. Create the GitHub repo

```bash
cd siteflow-affiliates
git init
git add .
git commit -m "Initial commit — SiteFlow affiliate tracking site"
gh repo create siteflow-affiliates --private --source=. --push
# (or create an empty private repo on github.com and `git remote add origin ...` + push)
```

## 2. Create a new Supabase project

1. https://supabase.com/dashboard → New project. Pick any name/region —
   this is a completely separate project from SiteFlow's.
2. Once it's provisioned, open **SQL Editor** and run the entire contents
   of `supabase/schema.sql` from this repo. That creates every table,
   RLS policy, and the signup trigger.
3. Go to **Project settings → API** and copy:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` (keep this one secret —
     it bypasses every RLS policy)
4. Go to **Authentication → URL configuration** and add your eventual
   Vercel URL (e.g. `https://siteflow-affiliates.vercel.app`) plus
   `http://localhost:3000` to the redirect allow-list, so email
   confirmation links work.

## 3. Deploy to a new Vercel project

1. https://vercel.com/new → import the `siteflow-affiliates` GitHub repo.
2. Add all the environment variables from `.env.example` in
   **Project settings → Environment variables**. You'll come back and fill
   in `SITEFLOW_WEBHOOK_SECRET` / `SITEFLOW_EXPORT_SECRET` / `CRON_SECRET`
   with values you make up yourself in step 4 — just make sure the *same*
   string is used on both sides.
3. Deploy. `vercel.json` already configures the daily reconciliation cron
   (runs at 04:00 UTC) — Vercel's Hobby plan allows cron jobs that run once a day, which is
   exactly what this uses.

## 4. Connect it to SiteFlow

In **SiteFlow's own** repo/Vercel project (not this one):

1. Run `supabase/schema-affiliate-referral.sql` (added to that repo) in
   SiteFlow's Supabase SQL editor. This adds the `referred_by_slug` column
   to `profiles` and updates the signup trigger to store it.
2. Add three env vars to SiteFlow's Vercel project, matching what you put
   in this project's env vars:
   - `AFFILIATE_WEBHOOK_URL` = `https://<this-site>/api/webhooks/siteflow-purchase`
   - `AFFILIATE_WEBHOOK_SECRET` = same value as `SITEFLOW_WEBHOOK_SECRET` here
   - `AFFILIATE_EXPORT_SECRET` = same value as `SITEFLOW_EXPORT_SECRET` here
3. Redeploy SiteFlow so `middleware.ts`, the updated `/register` page, and
   the updated Patreon webhook route go live.

## 5. Create your own admin account

Register normally at `/register` on this site with your own email. Then,
in **this project's** Supabase SQL editor, run:

```sql
update public.affiliates
set role = 'admin', status = 'approved', approved_at = now()
where email = 'you@example.com';
```

Log back in and you'll see the **Admin** link in the nav.

## 6. Test the whole loop end to end

1. As admin, approve a test affiliate account and note its slug, e.g.
   `maria-4k2p` (link: `https://siteflow-omega.vercel.app/?ref=maria-4k2p`).
2. Register a brand-new SiteFlow account (no link needed).
3. Use SiteFlow's `/api/patreon/test-simulate` route with `tier=referral` for
   that email, then open `/dashboard/affiliate-link` in SiteFlow and paste
   the affiliate's link.
4. Check this site's `commission_events` table (or the affiliate's own
   `/dashboard`): one pending row, `amount_usd` = 7.00, `sale_amount_usd` =
   the customer's price (35.99).
5. Submitting again inside the same 30 days must be refused by SiteFlow; no
   second row appears.

## How the commission is computed

- SiteFlow sends `paidAmountCents` (what the customer pays, for audit) when
  a link is submitted.
- `amount_usd` is always flat **$7.00** (`src/lib/commission.ts`);
  `sale_amount_usd` and `amount_source` are stored for audit, `commission_rate`
  is empty.
- If two submissions fall in the same calendar month (30-day windows), the
  later one is booked in the next free month so it is not lost.
- Before deploying: `/api/webhooks/siteflow-validate` is new (SiteFlow calls
  it to check a typed link). Same `SITEFLOW_WEBHOOK_SECRET`. `SITEFLOW_EXPORT_*`
  and `CRON_SECRET` are no longer used.
- Rows from before this change keep their old `amount_usd` and have empty
  sale/rate columns. Nothing is recalculated retroactively.
- Run `supabase/schema-commission-v2.sql` once (before deploying the code).

## Things worth knowing before this handles real money

- **Bank details are stored as plain text columns**, not encrypted at the
  column level. For a handful of affiliates this is a normal small-business
  risk tradeoff, but before this scales, consider Supabase Vault (or
  encrypting `bank_account_number` at the application layer) so a database
  leak doesn't expose account numbers directly.
- **Attribution is first-touch and permanent**: the first affiliate whose
  link a customer used owns that customer's commissions forever (enforced
  by the `unique(customer_email)` constraint on `referrals`). If two
  affiliates both promote the same lead, only the first link clicked (that
  led to a completed signup) gets credit.
- **Recurring = one submission per 30 days.** There is no automatic monthly credit; the customer must renew on Patreon and submit the link again.
- **Editing a link is safe**: old slugs are remembered (`affiliate_old_slugs`), so customers who signed up via an old link still earn the affiliate their monthly commission.
- **Self-referral is blocked**: an affiliate buying through their own link earns nothing.
- **Refunds/chargebacks are not clawed back automatically** — check Patreon before paying out.
- **Payouts are manual.** This system tracks who's owed what; it doesn't
  move any money. You still log into PayPal/your bank/Payoneer yourself
  each month and send it, then click "mark paid" here to clear the ledger.
- **The very first admin has to be promoted by hand** (step 5) — there's
  no separate admin-signup flow, by design, so nobody can grant themselves
  admin through the UI.
