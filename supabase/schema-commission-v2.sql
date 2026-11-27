-- Stage 4: commission = 30% of what the customer actually paid.
-- Run ONCE in the AFFILIATE project's Supabase SQL Editor (NOT SiteFlow's)
-- BEFORE deploying the new code. Safe to re-run. Existing rows stay valid
-- (they keep their old amount_usd; the new columns are simply empty).

alter table public.commission_events
  add column if not exists sale_amount_usd numeric(10, 2);
alter table public.commission_events
  add column if not exists commission_rate numeric(5, 4);
alter table public.commission_events
  add column if not exists amount_source text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'commission_events_amount_source_check'
      and conrelid = 'public.commission_events'::regclass
  ) then
    alter table public.commission_events
      add constraint commission_events_amount_source_check
      check (amount_source is null or amount_source in ('payload', 'config', 'default'));
  end if;
end $$;

-- No silent 7.50 any more: every writer must state the amount.
alter table public.commission_events alter column amount_usd drop default;
