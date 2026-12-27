create schema if not exists private;
revoke all on schema private from public,anon;
grant usage on schema private to authenticated;

create or replace function private.is_superadmin()
returns boolean language sql stable security definer set search_path=public,auth,pg_temp as $$
 select exists(select 1 from public.user_profiles up where up.id=auth.uid() and up.is_superadmin=true and up.status='ativo');
$$;
create or replace function private.has_platform_support_access(p_org_id text)
returns boolean language sql stable security invoker set search_path=public,auth,pg_temp as $$
 select auth.uid() is not null and private.is_superadmin() and exists(
  select 1 from public.platform_support_sessions s where s.admin_uid=auth.uid()
  and s.organization_id=p_org_id and s.ended_at is null and s.expires_at>now());
$$;
create or replace function private.current_platform_support_session_id(p_org_id text)
returns uuid language sql stable security invoker set search_path=public,auth,pg_temp as $$
 select s.id from public.platform_support_sessions s where auth.uid() is not null and private.is_superadmin()
 and s.admin_uid=auth.uid() and s.organization_id=p_org_id and s.ended_at is null and s.expires_at>now()
 order by s.started_at desc limit 1;
$$;
create or replace function private.is_active_org_member(p_org_id text)
returns boolean language sql stable security definer set search_path=public,auth,pg_temp as $$
 select private.has_platform_support_access(p_org_id) or exists(
  select 1 from public.organization_members m join public.user_profiles up on up.id=m.user_id
  join public.organizations o on o.id=m.organization_id where m.organization_id=p_org_id and m.user_id=auth.uid()
  and m.status='ativo' and up.status='ativo' and o.platform_status='active' and o.deleted_at is null);
$$;
create or replace function private.has_org_permission(p_org_id text,p_permission text)
returns boolean language sql stable security definer set search_path=public,auth,pg_temp as $$
 select private.has_platform_support_access(p_org_id) or exists(
  select 1 from public.organization_members m join public.user_profiles up on up.id=m.user_id
  join public.role_permissions rp on rp.role=m.role join public.organizations o on o.id=m.organization_id
  where m.organization_id=p_org_id and m.user_id=auth.uid() and m.status='ativo' and up.status='ativo'
  and o.platform_status='active' and o.deleted_at is null and rp.permission_code=p_permission);
$$;
create or replace function private.has_org_role(p_org_id text,p_roles text[])
returns boolean language sql stable security definer set search_path=public,auth,pg_temp as $$
 select private.has_platform_support_access(p_org_id) or exists(
  select 1 from public.organization_members m join public.user_profiles up on up.id=m.user_id
  join public.organizations o on o.id=m.organization_id where m.organization_id=p_org_id and m.user_id=auth.uid()
  and m.status='ativo' and up.status='ativo' and o.platform_status='active' and o.deleted_at is null
  and m.role=any(p_roles));
$$;
grant execute on all functions in schema private to authenticated;
revoke all on all functions in schema private from public,anon;

create or replace function public.is_superadmin()
returns boolean language sql stable security invoker set search_path=public,private,auth,pg_temp as $$ select private.is_superadmin(); $$;
create or replace function public.is_active_org_member(p_org_id text)
returns boolean language sql stable security invoker set search_path=public,private,auth,pg_temp as $$ select private.is_active_org_member(p_org_id); $$;
create or replace function public.has_org_permission(p_org_id text,p_permission text)
returns boolean language sql stable security invoker set search_path=public,private,auth,pg_temp as $$ select private.has_org_permission(p_org_id,p_permission); $$;
create or replace function public.has_org_role(p_org_id text,p_roles text[])
returns boolean language sql stable security invoker set search_path=public,private,auth,pg_temp as $$ select private.has_org_role(p_org_id,p_roles); $$;
grant execute on function public.is_superadmin() to authenticated;
grant execute on function public.is_active_org_member(text) to authenticated;
grant execute on function public.has_org_permission(text,text) to authenticated;
grant execute on function public.has_org_role(text,text[]) to authenticated;
revoke execute on function public.is_superadmin() from anon;
revoke execute on function public.is_active_org_member(text) from anon;
revoke execute on function public.has_org_permission(text,text) from anon;
revoke execute on function public.has_org_role(text,text[]) from anon;

do $$
declare p record; v_using text; v_check text; v_roles text;
begin
 for p in select schemaname,tablename,policyname,cmd,roles,qual,with_check from pg_policies
 where coalesce(qual,'') like '%has_platform_support_access(%' or coalesce(with_check,'') like '%has_platform_support_access(%'
 loop
  v_using:=case when p.qual is null then null else replace(p.qual,'has_platform_support_access(','private.has_platform_support_access(') end;
  v_check:=case when p.with_check is null then null else replace(p.with_check,'has_platform_support_access(','private.has_platform_support_access(') end;
  v_roles:=array_to_string(p.roles,', ');
  execute format('drop policy %I on %I.%I',p.policyname,p.schemaname,p.tablename);
  execute format('create policy %I on %I.%I as permissive for %s to %s%s%s',p.policyname,p.schemaname,p.tablename,p.cmd,v_roles,
   case when v_using is not null then format(' using (%s)',v_using) else '' end,
   case when v_check is not null then format(' with check (%s)',v_check) else '' end);
 end loop;
end; $$;

create or replace function public.audit_platform_support_mutation()
returns trigger language plpgsql security definer set search_path=public,private,auth,pg_temp as $$
declare v_row jsonb; v_org text; v_session uuid; v_id text; v_email text;
begin
 v_row:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 v_org:=v_row->>'organization_id';
 if v_org is null then return case when tg_op='DELETE' then old else new end; end if;
 v_session:=private.current_platform_support_session_id(v_org);
 if v_session is null then return case when tg_op='DELETE' then old else new end; end if;
 v_id:=coalesce(v_row->>'id',v_row->>'user_id',v_row->>'property_id',v_row->>'project_id','unknown');
 select email into v_email from auth.users where id=auth.uid();
 insert into public.platform_audit_logs(actor_uid,action,target_type,target_id,summary,metadata)
 values(auth.uid(),'support_'||lower(tg_op),tg_table_name,left(v_id,180),'Mutação executada durante sessão de suporte.',
 jsonb_build_object('organization_id',v_org,'support_session_id',v_session,'operation',tg_op,'actor_email',v_email));
 return case when tg_op='DELETE' then old else new end;
end; $$;

create or replace function public.get_active_platform_support_session()
returns table(id uuid,organization_id text,started_at timestamptz,expires_at timestamptz)
language sql stable security invoker set search_path=public,auth,pg_temp as $$
 select s.id,s.organization_id,s.started_at,s.expires_at from public.platform_support_sessions s
 where auth.uid() is not null and public.is_superadmin() and s.admin_uid=auth.uid()
 and s.ended_at is null and s.expires_at>now() order by s.started_at desc limit 1;
$$;
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path=public,pg_temp as $$ begin new.updated_at=now(); return new; end; $$;
create or replace function public.set_atualizado_em()
returns trigger language plpgsql set search_path=public,pg_temp as $$ begin new.atualizado_em=now(); return new; end; $$;
create or replace function public.storage_org_id(p_name text)
returns text language sql immutable set search_path=pg_catalog,pg_temp as $$
 select case when split_part(p_name,'/',1)='organizations' and char_length(split_part(p_name,'/',2))>0
 then split_part(p_name,'/',2) else null end;
$$;
revoke all on function public.require_current_calculation_snapshot_before_issue() from public,anon,authenticated;
drop function if exists public.has_platform_support_access(text);
drop function if exists public.current_platform_support_session_id(text);