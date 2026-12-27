create or replace function public.get_active_platform_support_session()
returns table(id uuid, organization_id text, started_at timestamptz, expires_at timestamptz)
language sql stable security definer set search_path=public,auth,pg_temp as $$
 select s.id,s.organization_id,s.started_at,s.expires_at from public.platform_support_sessions s
 where auth.uid() is not null and public.is_superadmin() and s.admin_uid=auth.uid()
 and s.ended_at is null and s.expires_at>now() order by s.started_at desc limit 1;
$$;
revoke all on function public.get_active_platform_support_session() from public,anon;
grant execute on function public.get_active_platform_support_session() to authenticated;
drop policy if exists org_members_superadmin_platform_read on public.organization_members;
create policy org_members_superadmin_platform_read on public.organization_members
for select to authenticated using(public.is_superadmin());