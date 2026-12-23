-- Merge Super Admin access into the existing tenant policies for operational records.
do $$
declare item record;
begin
  for item in select * from (values
    ('clients','clients_superadmin_all'),
    ('documents','documents_superadmin_all'),
    ('jobs','jobs_superadmin_all'),
    ('properties','properties_superadmin_all'),
    ('property_evidence','property_evidence_superadmin_all'),
    ('reports','reports_superadmin_all')
  ) as t(table_name, policy_name)
  loop
    execute format('drop policy if exists %I on public.%I', item.policy_name, item.table_name);
  end loop;
end $$;

-- Clients
drop policy if exists clients_select on public.clients;
create policy clients_select on public.clients for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists clients_insert on public.clients;
create policy clients_insert on public.clients for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'clients.write')));
drop policy if exists clients_update on public.clients;
create policy clients_update on public.clients for update to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'clients.write')))
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'clients.write')));
drop policy if exists clients_delete on public.clients;
create policy clients_delete on public.clients for delete to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'clients.write')));

-- Documents
drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'documents.write')));
drop policy if exists documents_update on public.documents;
create policy documents_update on public.documents for update to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'documents.write')))
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'documents.write')));
drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents for delete to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'documents.delete')));

-- Technical jobs
drop policy if exists jobs_select on public.jobs;
create policy jobs_select on public.jobs for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists jobs_insert on public.jobs;
create policy jobs_insert on public.jobs for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.write')));
drop policy if exists jobs_update on public.jobs;
create policy jobs_update on public.jobs for update to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.write')))
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.write')));
drop policy if exists jobs_delete on public.jobs;
create policy jobs_delete on public.jobs for delete to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.delete')));

-- Properties
drop policy if exists properties_select on public.properties;
create policy properties_select on public.properties for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists properties_insert on public.properties;
create policy properties_insert on public.properties for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'properties.write')));
drop policy if exists properties_update on public.properties;
create policy properties_update on public.properties for update to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'properties.write')))
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'properties.write')));
drop policy if exists properties_delete on public.properties;
create policy properties_delete on public.properties for delete to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'properties.write')));

-- Evidence
drop policy if exists property_evidence_select on public.property_evidence;
create policy property_evidence_select on public.property_evidence for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists property_evidence_insert on public.property_evidence;
create policy property_evidence_insert on public.property_evidence for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'documents.write')));
drop policy if exists property_evidence_update on public.property_evidence;
create policy property_evidence_update on public.property_evidence for update to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'documents.write')))
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'documents.write')));
drop policy if exists property_evidence_delete on public.property_evidence;
create policy property_evidence_delete on public.property_evidence for delete to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'documents.delete')));

-- Reports
drop policy if exists reports_select on public.reports;
create policy reports_select on public.reports for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'reports.edit_draft')));
drop policy if exists reports_update on public.reports;
create policy reports_update on public.reports for update to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'reports.edit_draft')))
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'reports.edit_draft')));
drop policy if exists reports_delete on public.reports;
create policy reports_delete on public.reports for delete to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'reports.approve_issue')));

-- Property history
drop policy if exists property_history_superadmin_select on public.property_history_events;
drop policy if exists property_history_select on public.property_history_events;
create policy property_history_select on public.property_history_events for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists property_history_superadmin_insert on public.property_history_events;
drop policy if exists property_history_insert on public.property_history_events;
create policy property_history_insert on public.property_history_events for insert to authenticated
with check ((select public.is_superadmin()) or ((select public.is_active_org_member(organization_id)) and actor_uid = (select auth.uid())));

-- Global image catalog is readable to signed-in users and writable only by Super Admin.
drop policy if exists image_catalog_admin on public.image_catalog;
drop policy if exists image_catalog_select on public.image_catalog;
create policy image_catalog_select on public.image_catalog for select to authenticated using (true);
drop policy if exists image_catalog_insert on public.image_catalog;
create policy image_catalog_insert on public.image_catalog for insert to authenticated with check ((select public.is_superadmin()));
drop policy if exists image_catalog_update on public.image_catalog;
create policy image_catalog_update on public.image_catalog for update to authenticated using ((select public.is_superadmin())) with check ((select public.is_superadmin()));
drop policy if exists image_catalog_delete on public.image_catalog;
create policy image_catalog_delete on public.image_catalog for delete to authenticated using ((select public.is_superadmin()));
