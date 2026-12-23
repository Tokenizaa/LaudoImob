create or replace function public.audit_superadmin_client_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid;
  action_name text;
  target_id text;
  org_id text;
  client_name text;
begin
  if not (select public.is_superadmin()) then
    return case when TG_OP = 'DELETE' then OLD else NEW end;
  end if;
  actor := auth.uid();
  if actor is null then
    return case when TG_OP = 'DELETE' then OLD else NEW end;
  end if;
  if TG_OP = 'DELETE' then
    target_id := OLD.id; org_id := OLD.organization_id; client_name := OLD.name;
    action_name := 'platform_client_deleted';
  elsif TG_OP = 'INSERT' then
    target_id := NEW.id; org_id := NEW.organization_id; client_name := NEW.name;
    action_name := 'platform_client_created';
  else
    target_id := NEW.id; org_id := NEW.organization_id; client_name := NEW.name;
    action_name := case when OLD.deleted_at is distinct from NEW.deleted_at and NEW.deleted_at is not null
      then 'platform_client_archived' else 'platform_client_updated' end;
  end if;
  insert into public.platform_audit_logs (actor_uid, action, target_type, target_id, summary, metadata)
  values (actor, action_name, 'client', target_id,
    'Cadastro de cliente "' || coalesce(client_name, 'sem nome') || '" alterado no Super Admin.',
    jsonb_build_object('organization_id', org_id));
  return case when TG_OP = 'DELETE' then OLD else NEW end;
end;
$$;

drop trigger if exists clients_superadmin_audit_trigger on public.clients;
create trigger clients_superadmin_audit_trigger
after insert or update or delete on public.clients
for each row execute function public.audit_superadmin_client_change();

revoke all on function public.audit_superadmin_client_change() from public, anon, authenticated;
