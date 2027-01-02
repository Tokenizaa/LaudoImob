begin;

select plan(16);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.calculation_reviews'::regclass),
  'calculation_reviews has row-level security enabled'
);

select ok(
  not has_table_privilege('anon', 'public.calculation_reviews', 'select'),
  'anon cannot read professional calculation reviews'
);
select ok(
  not has_table_privilege('anon', 'public.calculation_reviews', 'insert'),
  'anon cannot create professional calculation reviews'
);
select ok(
  has_table_privilege('authenticated', 'public.calculation_reviews', 'select'),
  'authenticated can read organization-scoped reviews through RLS'
);
select ok(
  has_table_privilege('authenticated', 'public.calculation_reviews', 'insert'),
  'authenticated can insert reviews through the authorized policy'
);
select ok(
  not has_table_privilege('authenticated', 'public.calculation_reviews', 'update'),
  'authenticated cannot update an existing review'
);
select ok(
  not has_table_privilege('authenticated', 'public.calculation_reviews', 'delete'),
  'authenticated cannot delete an existing review'
);
select ok(
  not has_table_privilege('authenticated', 'public.calculation_reviews', 'truncate'),
  'authenticated cannot truncate the review ledger'
);
select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'calculation_reviews'
      and policyname = 'calculation_reviews_insert_authorized'
  ),
  'review insertion is guarded by the professional identity and permission policy'
);
select ok(
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.calculation_reviews'::regclass
      and tgname = 'trg_calculation_reviews_append_only'
      and not tgisinternal
  ),
  'review ledger rejects update and delete mutations'
);

select ok(
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.report_versions'::regclass
      and tgname = 'trg_require_current_calculation_snapshot_before_issue'
      and not tgisinternal
  ),
  'issued report versions are guarded by the current calculation review'
);
select ok(
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.reports'::regclass
      and tgname = 'trg_require_current_calculation_snapshot_before_issue'
      and not tgisinternal
  ),
  'report status cannot bypass the calculation review gate'
);
select ok(
  position('quantificacao_custo' in (
    select pg_get_constraintdef(oid) from pg_constraint
    where conrelid = 'public.jobs'::regclass and conname = 'jobs_valuation_method_check'
  )) > 0,
  'job method constraint recognizes cost method identifiers without activating their engines'
);
select ok(position('comparative-factor-engine' in (select with_check from pg_policies where schemaname='public' and tablename='calculation_reviews' and policyname='calculation_reviews_insert_authorized')) > 0 and position('evolutive-calculation-engine' in (select with_check from pg_policies where schemaname='public' and tablename='calculation_reviews' and policyname='calculation_reviews_insert_authorized')) > 0,'professional review policy only accepts the active comparative and evolutive engines');
select ok(exists(select 1 from pg_trigger where tgrelid='public.report_versions'::regclass and tgname='trg_require_active_calculation_engine_before_issue' and not tgisinternal),'report version issuance rejects inactive and historical calculation engines');
select ok(exists(select 1 from pg_trigger where tgrelid='public.reports'::regclass and tgname='trg_require_active_calculation_engine_before_issue' and not tgisinternal),'report status updates reject inactive and historical calculation engines');

select * from finish();
rollback;
