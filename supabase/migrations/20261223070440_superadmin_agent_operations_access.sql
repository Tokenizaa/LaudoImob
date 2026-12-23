-- Allow the authenticated global Super Admin to inspect and administer agent operations
-- across organizations. Organization members retain their existing tenant-scoped policies.
do $$
declare item record;
begin
  for item in
    select table_name
    from information_schema.columns
    where table_schema = 'public'
      and column_name = 'organization_id'
      and table_name like 'agent_%'
    group by table_name
  loop
    execute format('drop policy if exists %I on public.%I', item.table_name || '_superadmin_all', item.table_name);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select public.is_superadmin())) with check ((select public.is_superadmin()))',
      item.table_name || '_superadmin_all', item.table_name
    );
  end loop;
end $$;
