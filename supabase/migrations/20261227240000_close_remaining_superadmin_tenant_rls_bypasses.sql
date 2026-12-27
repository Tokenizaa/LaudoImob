create or replace function public.has_org_role(p_org_id text,p_roles text[])
returns boolean language sql stable security definer set search_path=public,auth,pg_temp as $$
 select public.has_platform_support_access(p_org_id) or exists(
  select 1 from public.organization_members m join public.user_profiles up on up.id=m.user_id
  join public.organizations o on o.id=m.organization_id
  where m.organization_id=p_org_id and m.user_id=auth.uid() and m.status='ativo'
  and up.status='ativo' and o.platform_status='active' and o.deleted_at is null
  and m.role=any(p_roles)
 );
$$;
drop policy if exists org_members_superadmin_platform_all on public.organization_members;
create policy org_members_superadmin_platform_all on public.organization_members
for all to authenticated using(public.is_superadmin()) with check(public.is_superadmin());
drop policy if exists agents_select on public.agents;
create policy agents_select on public.agents for select to authenticated
using((public.is_superadmin() and organization_id is null) or public.has_platform_support_access(organization_id) or public.is_active_org_member(organization_id));
drop policy if exists agents_insert on public.agents;
create policy agents_insert on public.agents for insert to authenticated
with check((public.is_superadmin() and organization_id is null) or public.has_platform_support_access(organization_id) or public.has_org_permission(organization_id,'org.manage'));
drop policy if exists agents_update on public.agents;
create policy agents_update on public.agents for update to authenticated
using((public.is_superadmin() and organization_id is null) or public.has_platform_support_access(organization_id) or public.has_org_permission(organization_id,'org.manage'))
with check((public.is_superadmin() and organization_id is null) or public.has_platform_support_access(organization_id) or public.has_org_permission(organization_id,'org.manage'));
drop policy if exists agents_delete on public.agents;
create policy agents_delete on public.agents for delete to authenticated
using((public.is_superadmin() and organization_id is null) or public.has_platform_support_access(organization_id) or public.has_org_permission(organization_id,'org.manage'));