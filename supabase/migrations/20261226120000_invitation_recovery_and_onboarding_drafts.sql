create table if not exists public.onboarding_drafts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  organization_id text null references public.organizations(id) on delete set null,
  step smallint not null default 1 check (step between 1 and 7),
  draft jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.onboarding_drafts enable row level security;
revoke all on table public.onboarding_drafts from anon, authenticated;
grant select, insert, update, delete on table public.onboarding_drafts to authenticated;
drop policy if exists onboarding_drafts_select_own on public.onboarding_drafts;
create policy onboarding_drafts_select_own on public.onboarding_drafts for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists onboarding_drafts_insert_own on public.onboarding_drafts;
create policy onboarding_drafts_insert_own on public.onboarding_drafts for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists onboarding_drafts_update_own on public.onboarding_drafts;
create policy onboarding_drafts_update_own on public.onboarding_drafts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists onboarding_drafts_delete_own on public.onboarding_drafts;
create policy onboarding_drafts_delete_own on public.onboarding_drafts for delete to authenticated using ((select auth.uid()) = user_id);

create or replace function public.has_pending_platform_invitation_for_current_user()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.platform_global_invitations i
    join auth.users u on lower(u.email) = lower(i.email)
    where u.id = (select auth.uid())
      and u.email_confirmed_at is not null
      and i.status = 'pending'
      and (i.expires_at is null or i.expires_at > now())
  );
$$;
revoke all on function public.has_pending_platform_invitation_for_current_user() from public, anon;
grant execute on function public.has_pending_platform_invitation_for_current_user() to authenticated;

create or replace function public.accept_platform_invitation_for_current_user(
  p_org_name text, p_cnpj text default null, p_city text default null,
  p_state text default null, p_is_demo boolean default false
)
returns public.organizations language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_display_name text;
  v_invitation public.platform_global_invitations;
  v_org public.organizations;
begin
  if v_uid is null then
    raise exception 'É necessário entrar na conta indicada no convite.' using errcode = '42501';
  end if;
  select lower(u.email), coalesce(p.display_name, u.email)
    into v_email, v_display_name
  from auth.users u left join public.user_profiles p on p.id = u.id
  where u.id = v_uid and u.email_confirmed_at is not null;
  if v_email is null then
    raise exception 'Confirme o e-mail da conta antes de aceitar o convite.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_org_name, ''))) < 2 then
    raise exception 'Informe o nome da empresa.' using errcode = '22023';
  end if;

  select * into v_invitation from public.platform_global_invitations i
  where lower(i.email) = v_email and i.status = 'pending'
    and (i.expires_at is null or i.expires_at > now())
  order by i.created_at desc limit 1 for update;

  if not found then
    select o.* into v_org
    from public.organizations o
    join public.organization_members m on m.organization_id = o.id
    where m.user_id = v_uid and m.status = 'ativo' and m.role in ('admin','owner')
    order by o.created_at desc limit 1;
    if found then return v_org; end if;
    raise exception 'Não existe convite empresarial pendente e válido para o e-mail autenticado.' using errcode = '42501';
  end if;
  if exists (select 1 from public.organization_members m where m.user_id = v_uid and m.status = 'ativo') then
    raise exception 'Esta conta já possui vínculo empresarial ativo.' using errcode = '23505';
  end if;

  insert into public.organizations (id,name,cnpj,city,state,owner_uid,is_demo,platform_status,onboarding_completed,onboarding_step)
  values (
    'org_' || replace(gen_random_uuid()::text, '-', ''),
    left(btrim(p_org_name),160),
    nullif(left(btrim(coalesce(p_cnpj,'')),32),''),
    nullif(left(btrim(coalesce(p_city,'')),100),''),
    nullif(upper(left(btrim(coalesce(p_state,'')),10)),''),
    v_uid, coalesce(p_is_demo,false), 'active', false, 1
  ) returning * into v_org;

  insert into public.organization_members (organization_id,user_id,display_name,email,role,status)
  values (v_org.id,v_uid,left(v_display_name,120),left(v_email,180),'admin','ativo');
  update public.user_profiles set default_org_id = v_org.id where id = v_uid;
  update public.platform_global_invitations
    set status='accepted', accepted_by=v_uid, accepted_at=now()
    where id=v_invitation.id;
  insert into public.platform_audit_logs (actor_uid,action,target_type,target_id,summary,metadata)
  values (v_uid,'first_admin_invitation_accepted','organization',v_org.id,
    'Convite de primeiro administrador aceito e empresa criada.',
    jsonb_build_object('invitation_id',v_invitation.id,'organization_name',v_org.name,'accepted_without_browser_token',true));
  return v_org;
end;
$$;
revoke all on function public.accept_platform_invitation_for_current_user(text,text,text,text,boolean) from public, anon;
grant execute on function public.accept_platform_invitation_for_current_user(text,text,text,text,boolean) to authenticated;
