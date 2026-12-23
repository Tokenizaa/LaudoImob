-- Explicit global access for Super Admin to operational records, protected by the DB profile flag.
do $$
declare item record;
begin
  for item in select * from (values
    ('jobs','jobs_superadmin_all'),
    ('properties','properties_superadmin_all'),
    ('documents','documents_superadmin_all'),
    ('property_evidence','property_evidence_superadmin_all'),
    ('reports','reports_superadmin_all')
  ) as t(table_name, policy_name)
  loop
    execute format('drop policy if exists %I on public.%I', item.policy_name, item.table_name);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select public.is_superadmin())) with check ((select public.is_superadmin()))',
      item.policy_name, item.table_name
    );
  end loop;
end $$;

drop policy if exists property_history_superadmin_select on public.property_history_events;
create policy property_history_superadmin_select on public.property_history_events
for select to authenticated
using ((select public.is_superadmin()));

drop policy if exists property_history_superadmin_insert on public.property_history_events;
create policy property_history_superadmin_insert on public.property_history_events
for insert to authenticated
with check ((select public.is_superadmin()) and actor_uid = (select auth.uid()));
