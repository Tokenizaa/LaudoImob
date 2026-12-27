create table if not exists public.platform_support_sessions (
 id uuid primary key default gen_random_uuid(),
 admin_uid uuid not null references auth.users(id) on delete restrict,
 organization_id text not null references public.organizations(id) on delete restrict,
 reason text,
 started_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '60 minutes'),
 ended_at timestamptz,
 created_at timestamptz not null default now(),
 constraint platform_support_sessions_reason_length check(reason is null or char_length(reason)<=500),
 constraint platform_support_sessions_expiry check(expires_at>started_at)
);
create index if not exists platform_support_sessions_active_idx on public.platform_support_sessions(admin_uid,organization_id,expires_at) where ended_at is null;
alter table public.platform_support_sessions enable row level security;
revoke all on public.platform_support_sessions from anon,authenticated;

create or replace function public.has_platform_support_access(p_org_id text)
returns boolean language sql stable security definer set search_path=public,auth,pg_temp as $$
 select auth.uid() is not null and public.is_superadmin() and exists(
  select 1 from public.platform_support_sessions s where s.admin_uid=auth.uid()
  and s.organization_id=p_org_id and s.ended_at is null and s.expires_at>now()
 );
$$;
create or replace function public.current_platform_support_session_id(p_org_id text)
returns uuid language sql stable security definer set search_path=public,auth,pg_temp as $$
 select s.id from public.platform_support_sessions s where auth.uid() is not null
 and public.is_superadmin() and s.admin_uid=auth.uid() and s.organization_id=p_org_id
 and s.ended_at is null and s.expires_at>now() order by s.started_at desc limit 1;
$$;
create or replace function public.start_platform_support_session(p_org_id text,p_reason text default null)
returns uuid language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_uid uuid:=auth.uid(); v_session uuid; v_name text;
begin
 if v_uid is null or not public.is_superadmin() then raise exception 'Apenas Super Admin autenticado.' using errcode='42501'; end if;
 select name into v_name from public.organizations where id=p_org_id and platform_status='active' and deleted_at is null;
 if not found then raise exception 'Empresa indisponível para suporte.' using errcode='P0002'; end if;
 update public.platform_support_sessions set ended_at=now() where admin_uid=v_uid and ended_at is null;
 insert into public.platform_support_sessions(admin_uid,organization_id,reason,expires_at)
 values(v_uid,p_org_id,nullif(left(btrim(coalesce(p_reason,'')),500),''),now()+interval '60 minutes') returning id into v_session;
 insert into public.platform_audit_logs(actor_uid,action,target_type,target_id,summary,metadata)
 values(v_uid,'platform_support_started','organization',p_org_id,'Sessão temporária de suporte iniciada para '||v_name||'.',
 jsonb_build_object('support_session_id',v_session,'expires_at',now()+interval '60 minutes'));
 return v_session;
end; $$;
create or replace function public.end_platform_support_session(p_session_id uuid)
returns void language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_uid uuid:=auth.uid(); v_org text;
begin
 if v_uid is null or not public.is_superadmin() then raise exception 'Apenas Super Admin autenticado.' using errcode='42501'; end if;
 update public.platform_support_sessions set ended_at=now()
 where id=p_session_id and admin_uid=v_uid and ended_at is null returning organization_id into v_org;
 if v_org is null then raise exception 'Sessão inexistente, expirada ou encerrada.' using errcode='P0002'; end if;
 insert into public.platform_audit_logs(actor_uid,action,target_type,target_id,summary,metadata)
 values(v_uid,'platform_support_ended','organization',v_org,'Sessão temporária de suporte encerrada.',jsonb_build_object('support_session_id',p_session_id));
end; $$;

revoke all on function public.has_platform_support_access(text) from public,anon;
revoke all on function public.current_platform_support_session_id(text) from public,anon;
revoke all on function public.start_platform_support_session(text,text) from public,anon;
revoke all on function public.end_platform_support_session(uuid) from public,anon;
grant execute on function public.has_platform_support_access(text) to authenticated;
grant execute on function public.current_platform_support_session_id(text) to authenticated;
grant execute on function public.start_platform_support_session(text,text) to authenticated;
grant execute on function public.end_platform_support_session(uuid) to authenticated;

create or replace function public.is_active_org_member(p_org_id text)
returns boolean language sql stable security definer set search_path=public,auth,pg_temp as $$
 select public.has_platform_support_access(p_org_id) or exists(
  select 1 from public.organization_members m join public.user_profiles up on up.id=m.user_id
  join public.organizations o on o.id=m.organization_id
  where m.organization_id=p_org_id and m.user_id=auth.uid() and m.status='ativo'
  and up.status='ativo' and o.platform_status='active' and o.deleted_at is null
 );
$$;
create or replace function public.has_org_permission(p_org_id text,p_permission text)
returns boolean language sql stable security definer set search_path=public,auth,pg_temp as $$
 select public.has_platform_support_access(p_org_id) or exists(
  select 1 from public.organization_members m join public.user_profiles up on up.id=m.user_id
  join public.role_permissions rp on rp.role=m.role join public.organizations o on o.id=m.organization_id
  where m.organization_id=p_org_id and m.user_id=auth.uid() and m.status='ativo'
  and up.status='ativo' and o.platform_status='active' and o.deleted_at is null
  and rp.permission_code=p_permission
 );
$$;

do $$
declare p record; v_using text; v_check text; v_roles text;
begin
 for p in select pol.schemaname,pol.tablename,pol.policyname,pol.cmd,pol.roles,pol.qual,pol.with_check
 from pg_policies pol where pol.schemaname='public' and pol.tablename not like 'platform\_%' escape '\'
 and exists(select 1 from information_schema.columns c where c.table_schema=pol.schemaname and c.table_name=pol.tablename and c.column_name='organization_id')
 and (coalesce(pol.qual,'') like '%is_superadmin()%' or coalesce(pol.with_check,'') like '%is_superadmin()%')
 loop
  v_using:=case when p.qual is null then null else replace(p.qual,'is_superadmin()','has_platform_support_access(organization_id)') end;
  v_check:=case when p.with_check is null then null else replace(p.with_check,'is_superadmin()','has_platform_support_access(organization_id)') end;
  v_roles:=array_to_string(p.roles,', ');
  execute format('drop policy %I on %I.%I',p.policyname,p.schemaname,p.tablename);
  execute format('create policy %I on %I.%I as permissive for %s to %s%s%s',p.policyname,p.schemaname,p.tablename,p.cmd,v_roles,
   case when v_using is not null then format(' using (%s)',v_using) else '' end,
   case when v_check is not null then format(' with check (%s)',v_check) else '' end);
 end loop;
end; $$;

drop policy if exists bt_org_objects_select on storage.objects;
create policy bt_org_objects_select on storage.objects for select to authenticated
using(bucket_id=any(array['documents','reports','property-images','attachments'])
 and storage_org_id(name) is not null
 and (is_active_org_member(storage_org_id(name)) or has_platform_support_access(storage_org_id(name))));

create or replace function public.audit_platform_support_mutation()
returns trigger language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare v_row jsonb; v_org text; v_session uuid; v_id text; v_email text;
begin
 v_row:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 v_org:=v_row->>'organization_id';
 if v_org is null then return case when tg_op='DELETE' then old else new end; end if;
 v_session:=public.current_platform_support_session_id(v_org);
 if v_session is null then return case when tg_op='DELETE' then old else new end; end if;
 v_id:=coalesce(v_row->>'id',v_row->>'user_id',v_row->>'property_id',v_row->>'project_id','unknown');
 select email into v_email from auth.users where id=auth.uid();
 insert into public.platform_audit_logs(actor_uid,action,target_type,target_id,summary,metadata)
 values(auth.uid(),'support_'||lower(tg_op),tg_table_name,left(v_id,180),'Mutação executada durante sessão de suporte.',
 jsonb_build_object('organization_id',v_org,'support_session_id',v_session,'operation',tg_op,'actor_email',v_email));
 return case when tg_op='DELETE' then old else new end;
end; $$;
revoke all on function public.audit_platform_support_mutation() from public,anon,authenticated;
do $$
declare t record;
begin
 for t in select c.table_name from information_schema.columns c where c.table_schema='public' and c.column_name='organization_id'
 and c.table_name<>'audit_logs' and c.table_name not like 'platform\_%' escape '\'
 loop
  execute format('drop trigger if exists audit_platform_support_mutation on public.%I',t.table_name);
  execute format('create trigger audit_platform_support_mutation after insert or update or delete on public.%I for each row execute function public.audit_platform_support_mutation()',t.table_name);
 end loop;
end; $$;
