drop policy if exists agent_approvals_superadmin_all on public.agent_approvals;
drop policy if exists agent_approvals_select on public.agent_approvals;
create policy agent_approvals_select on public.agent_approvals
for select to authenticated
using ((select public.is_superadmin()) or (select public.is_active_org_member(organization_id)));
drop policy if exists agent_approvals_insert on public.agent_approvals;
create policy agent_approvals_insert on public.agent_approvals
for insert to authenticated
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'reports.approve_issue')));
drop policy if exists agent_approvals_update on public.agent_approvals;
create policy agent_approvals_update on public.agent_approvals
for update to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'reports.approve_issue')))
with check ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'reports.approve_issue')));
drop policy if exists agent_approvals_delete on public.agent_approvals;
create policy agent_approvals_delete on public.agent_approvals
for delete to authenticated
using ((select public.is_superadmin()) or (select public.has_org_permission(organization_id, 'reports.approve_issue')));

drop policy if exists agent_memories_insert on public.agent_memories;
create policy agent_memories_insert on public.agent_memories
for insert to authenticated
with check ((select public.is_superadmin()) or ((select public.has_org_permission(organization_id, 'jobs.write')) and created_by = (select auth.uid())));

drop policy if exists agent_messages_insert on public.agent_messages;
create policy agent_messages_insert on public.agent_messages
for insert to authenticated
with check ((select public.is_superadmin()) or ((select public.has_org_permission(organization_id, 'jobs.write')) and created_by = (select auth.uid())));

drop policy if exists agent_task_events_insert on public.agent_task_events;
create policy agent_task_events_insert on public.agent_task_events
for insert to authenticated
with check ((select public.is_superadmin()) or ((select public.has_org_permission(organization_id, 'jobs.write')) and actor_uid = (select auth.uid())));

drop policy if exists ai_execution_logs_insert on public.ai_execution_logs;
create policy ai_execution_logs_insert on public.ai_execution_logs
for insert to authenticated
with check ((select public.is_active_org_member(organization_id)) and actor_uid = (select auth.uid()));
