-- Merge global Super Admin access into each existing command-specific policy.
-- This avoids stacking permissive FOR ALL policies over tenant policies.
do $$
declare item record;
begin
  for item in select * from (values
    ('agent_assignments','agent_assignments_superadmin_all'),
    ('agent_document_versions','agent_document_versions_superadmin_all'),
    ('agent_memories','agent_memories_superadmin_all'),
    ('agent_messages','agent_messages_superadmin_all'),
    ('agent_projects','agent_projects_superadmin_all'),
    ('agent_task_events','agent_task_events_superadmin_all'),
    ('agent_tasks','agent_tasks_superadmin_all'),
    ('agent_workspace_documents','agent_workspace_documents_superadmin_all'),
    ('agents','agents_superadmin_all')
  ) as t(table_name, policy_name)
  loop
    execute format('drop policy if exists %I on public.%I', item.policy_name, item.table_name);
  end loop;
end $$;

-- Assignments
drop policy if exists agent_assignments_select on public.agent_assignments;
create policy agent_assignments_select on public.agent_assignments for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists agent_assignments_insert on public.agent_assignments;
create policy agent_assignments_insert on public.agent_assignments for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.assign')));
drop policy if exists agent_assignments_update on public.agent_assignments;
create policy agent_assignments_update on public.agent_assignments for update to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.assign')))
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.assign')));
drop policy if exists agent_assignments_delete on public.agent_assignments;
create policy agent_assignments_delete on public.agent_assignments for delete to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.assign')));

-- Agent document versions
drop policy if exists agent_document_versions_select on public.agent_document_versions;
create policy agent_document_versions_select on public.agent_document_versions for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists agent_document_versions_insert on public.agent_document_versions;
create policy agent_document_versions_insert on public.agent_document_versions for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'org.manage')));

-- Agent memories and messages are append-only from the application.
drop policy if exists agent_memories_select on public.agent_memories;
create policy agent_memories_select on public.agent_memories for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists agent_messages_select on public.agent_messages;
create policy agent_messages_select on public.agent_messages for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));

-- Agent execution projects
drop policy if exists agent_projects_select on public.agent_projects;
create policy agent_projects_select on public.agent_projects for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists agent_projects_insert on public.agent_projects;
create policy agent_projects_insert on public.agent_projects for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.write')));
drop policy if exists agent_projects_update on public.agent_projects;
create policy agent_projects_update on public.agent_projects for update to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.write')))
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.write')));
drop policy if exists agent_projects_delete on public.agent_projects;
create policy agent_projects_delete on public.agent_projects for delete to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.delete')));

-- Agent events are append-only.
drop policy if exists agent_task_events_select on public.agent_task_events;
create policy agent_task_events_select on public.agent_task_events for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));

-- Agent tasks
drop policy if exists agent_tasks_select on public.agent_tasks;
create policy agent_tasks_select on public.agent_tasks for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists agent_tasks_insert on public.agent_tasks;
create policy agent_tasks_insert on public.agent_tasks for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.write')));
drop policy if exists agent_tasks_update on public.agent_tasks;
create policy agent_tasks_update on public.agent_tasks for update to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.write')))
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.write')));
drop policy if exists agent_tasks_delete on public.agent_tasks;
create policy agent_tasks_delete on public.agent_tasks for delete to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'jobs.delete')));

-- Agent workspace documents
drop policy if exists agent_workspace_documents_select on public.agent_workspace_documents;
create policy agent_workspace_documents_select on public.agent_workspace_documents for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists agent_workspace_documents_insert on public.agent_workspace_documents;
create policy agent_workspace_documents_insert on public.agent_workspace_documents for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'org.manage')));
drop policy if exists agent_workspace_documents_update on public.agent_workspace_documents;
create policy agent_workspace_documents_update on public.agent_workspace_documents for update to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'org.manage')))
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'org.manage')));
drop policy if exists agent_workspace_documents_delete on public.agent_workspace_documents;
create policy agent_workspace_documents_delete on public.agent_workspace_documents for delete to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'org.manage')));

-- Agent registry
drop policy if exists agents_select on public.agents;
create policy agents_select on public.agents for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists agents_insert on public.agents;
create policy agents_insert on public.agents for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'org.manage')));
drop policy if exists agents_update on public.agents;
create policy agents_update on public.agents for update to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'org.manage')))
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'org.manage')));
drop policy if exists agents_delete on public.agents;
create policy agents_delete on public.agents for delete to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'org.manage')));

-- Global department catalog: public read, Super Admin write only.
drop policy if exists agent_departments_admin on public.agent_departments;
drop policy if exists agent_departments_insert on public.agent_departments;
create policy agent_departments_insert on public.agent_departments for insert to authenticated
with check ((select public.is_superadmin()));
drop policy if exists agent_departments_update on public.agent_departments;
create policy agent_departments_update on public.agent_departments for update to authenticated
using ((select public.is_superadmin())) with check ((select public.is_superadmin()));
drop policy if exists agent_departments_delete on public.agent_departments;
create policy agent_departments_delete on public.agent_departments for delete to authenticated
using ((select public.is_superadmin()));
