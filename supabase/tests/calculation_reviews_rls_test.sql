begin;

select plan(10);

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

select * from finish();
rollback;
